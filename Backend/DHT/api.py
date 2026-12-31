from datetime import timedelta

from django.conf import settings
from django.contrib.auth import authenticate, get_user_model
from django.db import transaction
from django.db.models import Avg, Count, Max, Min
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.dateparse import parse_datetime
from rest_framework import generics, status
from rest_framework.authtoken.models import Token
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny, IsAdminUser, IsAuthenticated
from rest_framework.response import Response

from .models import Configuration, Dht11, Incident, MessageIncident, Operateur
from .serializers import (
    ROLE_TO_NUM,
    ConfigurationSerializer,
    DHT11serialize,
    IncidentDetailSerializer,
    IncidentSerializer,
    MessageIncidentSerializer,
    UserCreateSerializer,
    serialize_user,
)
from .services import predire_temperature, traiter_mesure
from .mqtt_client import publish_led_command

User = get_user_model()


def _get_profil(user):
    return Operateur.objects.filter(user=user).first()


def _check_incident_access(user):
    """Autorise les opérateurs (TECH/MANAGER/CEO) et les administrateurs staff.

    Un utilisateur authentifié sans profil Operateur et non staff reçoit 403 (TP page 6).
    """
    profil = _get_profil(user)
    if profil is not None:
        return profil, None
    if user.is_staff:
        return None, None
    return None, Response(
        {'detail': 'Profil opérateur requis pour accéder aux incidents.'},
        status=status.HTTP_403_FORBIDDEN,
    )


def _forbid_admin_only_measures(user):
    """Empêche un compte administrateur sans profil opérateur d'accéder au dashboard des mesures."""
    if user.is_staff and _get_profil(user) is None:
        return Response(
            {'detail': "L'administrateur ne consulte pas le tableau de bord des mesures."},
            status=status.HTTP_403_FORBIDDEN,
        )
    return None


def _incident_counts():
    open_count = Incident.objects.filter(en_cours=True).count()
    closed_count = Incident.objects.filter(en_cours=False).count()
    return open_count, closed_count


# ---------------------------------------------------------------------------
# Capteur DHT11 / ESP8266 (ouvert en local, voir Mission 3)
# ---------------------------------------------------------------------------

class Dhtviews(generics.CreateAPIView):
    """Réception des mesures depuis le capteur ESP8266 ou le simulateur."""

    queryset = Dht11.objects.all()
    serializer_class = DHT11serialize

    def get_permissions(self):
        return [AllowAny() if settings.MESURES_HTTP_PUBLIQUES else IsAuthenticated()]

    @transaction.atomic
    def perform_create(self, serializer):
        mesure = serializer.save()
        traiter_mesure(mesure)


# ---------------------------------------------------------------------------
# Authentification (Token DRF)
# ---------------------------------------------------------------------------

@api_view(['POST'])
@permission_classes([AllowAny])
def auth_login(request):
    username = (request.data.get('username') or '').strip()
    password = request.data.get('password') or ''
    if not username or not password:
        return Response(
            {'detail': "Nom d'utilisateur et mot de passe requis."},
            status=status.HTTP_400_BAD_REQUEST,
        )
    user = authenticate(request, username=username, password=password)
    if user is None:
        return Response(
            {'detail': 'Identifiants invalides.'},
            status=status.HTTP_401_UNAUTHORIZED,
        )
    if not user.is_active:
        return Response(
            {'detail': 'Ce compte est désactivé.'},
            status=status.HTTP_403_FORBIDDEN,
        )
    token, _ = Token.objects.get_or_create(user=user)
    return Response({
        'token': token.key,
        'user': serialize_user(user),
    })


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def auth_logout(request):
    Token.objects.filter(user=request.user).delete()
    return Response({'detail': 'Déconnexion réussie.'})


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def auth_me(request):
    return Response(serialize_user(request.user))


# ---------------------------------------------------------------------------
# Télémétrie, tableau de bord et prédiction IA (Mission 3 : IsAuthenticated)
# ---------------------------------------------------------------------------

@api_view(['GET'])
@permission_classes([IsAuthenticated])
def Dlist(request):
    denied = _forbid_admin_only_measures(request.user)
    if denied is not None:
        return denied
    qs = Dht11.objects.all().order_by('-dt', '-id')
    hours = request.query_params.get('hours')
    if hours:
        try:
            since = timezone.now() - timedelta(hours=float(hours))
            qs = qs.filter(dt__gte=since)
        except ValueError:
            pass
    limit = request.query_params.get('limit')
    if limit:
        try:
            qs = qs[:max(1, min(2000, int(limit)))]
        except ValueError:
            pass
    data = DHT11serialize(qs, many=True).data
    return Response({'data': data})


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def latest_reading(request):
    denied = _forbid_admin_only_measures(request.user)
    if denied is not None:
        return denied
    mesure = Dht11.objects.all().order_by('-dt', '-id').first()
    if mesure is None:
        return Response(
            {'detail': 'Aucune mesure enregistrée.'},
            status=status.HTTP_404_NOT_FOUND,
        )
    cfg = Configuration.get_active()
    return Response({
        'mesure': DHT11serialize(mesure).data,
        'config': ConfigurationSerializer(cfg).data,
    })


def _lire_borne(request, nom):
    """Lit une date ISO 8601 facultative ; lève ValueError si elle est invalide."""
    brut = request.query_params.get(nom)
    if not brut:
        return None
    valeur = parse_datetime(brut)
    if valeur is None:
        raise ValueError(nom)
    return valeur if timezone.is_aware(valeur) else timezone.make_aware(valeur)


def _mesures_pour_courbe(qs, groupes=75):
    """Mesures dans l'ordre chronologique, réduites à environ 300 points.

    Chaque groupe garde ses extrêmes de température et d'humidité : la courbe couvre
    toute la période et aucun pic hors plage ne disparaît.
    """
    points = list(qs.order_by('dt', 'id').values_list('id', 'temp', 'hum'))
    if len(points) <= groupes * 4:
        return qs.order_by('dt', 'id')
    gardes = {points[0][0], points[-1][0]}
    for g in range(groupes):
        groupe = points[g * len(points) // groupes:(g + 1) * len(points) // groupes]
        for col in (1, 2):
            valides = [p for p in groupe if p[col] is not None]
            if valides:
                gardes.add(min(valides, key=lambda p: p[col])[0])
                gardes.add(max(valides, key=lambda p: p[col])[0])
    return Dht11.objects.filter(pk__in=gardes).order_by('dt', 'id')


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def dashboard_summary(request):
    denied = _forbid_admin_only_measures(request.user)
    if denied is not None:
        return denied
    period = (request.query_params.get('period') or '24h').lower()
    try:
        date_from = _lire_borne(request, 'date_from')
        date_to = _lire_borne(request, 'date_to')
    except ValueError:
        return Response({'detail': 'Date invalide.'}, status=status.HTTP_400_BAD_REQUEST)
    if date_from and date_to and date_from >= date_to:
        return Response(
            {'detail': 'La date de début doit précéder la date de fin.'},
            status=status.HTTP_400_BAD_REQUEST,
        )
    cfg = Configuration.get_active()
    now = timezone.now()

    qs_all = Dht11.objects.all()
    if date_from or date_to:
        # Plage choisie dans les calendriers : début inclus, fin exclue.
        period = 'custom'
        qs_period = qs_all
        if date_from:
            qs_period = qs_period.filter(dt__gte=date_from)
        if date_to:
            qs_period = qs_period.filter(dt__lt=date_to)
    elif period == '24h':
        qs_period = qs_all.filter(dt__gte=now - timedelta(hours=24))
    elif period == '7d':
        qs_period = qs_all.filter(dt__gte=now - timedelta(days=7))
    elif period == '30d':
        qs_period = qs_all.filter(dt__gte=now - timedelta(days=30))
    else:
        period = 'all'
        qs_period = qs_all

    # Si aucune mesure dans les 24h (ex. données historiques), on renvoie les 60 dernières
    used_fallback = False
    if period == '24h' and not qs_period.exists() and qs_all.exists():
        series_list = list(reversed(qs_all.order_by('-dt', '-id')[:60]))
        qs_stats = qs_all
        used_fallback = True
    else:
        series_list = _mesures_pour_courbe(qs_period)
        qs_stats = qs_period if period == 'custom' or qs_period.exists() else qs_all

    agg = qs_stats.filter(temp__isnull=False).aggregate(
        temp_min=Min('temp'),
        temp_max=Max('temp'),
        temp_avg=Avg('temp'),
        hum_min=Min('hum'),
        hum_max=Max('hum'),
        hum_avg=Avg('hum'),
        count=Count('id'),
    )
    latest = qs_all.order_by('-dt', '-id').first()
    active_incident = Incident.objects.filter(en_cours=True).annotate(
        nb_messages=Count('messages')
    ).first()
    open_count, closed_count = _incident_counts()
    profil = _get_profil(request.user)

    return Response({
        'period': period,
        'used_fallback': used_fallback,
        'latest': DHT11serialize(latest).data if latest else None,
        'config': ConfigurationSerializer(cfg).data,
        'stats': {
            'temp_min': round(agg['temp_min'], 2) if agg['temp_min'] is not None else None,
            'temp_max': round(agg['temp_max'], 2) if agg['temp_max'] is not None else None,
            'temp_avg': round(agg['temp_avg'], 2) if agg['temp_avg'] is not None else None,
            'hum_min': round(agg['hum_min'], 1) if agg['hum_min'] is not None else None,
            'hum_max': round(agg['hum_max'], 1) if agg['hum_max'] is not None else None,
            'hum_avg': round(agg['hum_avg'], 1) if agg['hum_avg'] is not None else None,
            'count': agg['count'] or 0,
            'total_readings': qs_all.count(),
            'open_incidents': open_count,
            'closed_incidents': closed_count,
            'total_incidents': open_count + closed_count,
        },
        'active_incident': (
            IncidentSerializer(active_incident, context={'profil': profil}).data
            if active_incident else None
        ),
        'series': DHT11serialize(series_list, many=True).data,
        'prediction': predire_temperature(horizon_steps=6),
    })


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def prediction_view(request):
    denied = _forbid_admin_only_measures(request.user)
    if denied is not None:
        return denied
    return Response(predire_temperature(horizon_steps=6))


# ---------------------------------------------------------------------------
# Incidents, ACK (3 rôles), discussion et clôture
# ---------------------------------------------------------------------------

@api_view(['GET'])
@permission_classes([IsAuthenticated])
def incidents_list(request):
    profil, err = _check_incident_access(request.user)
    if err is not None:
        return err

    qs = Incident.objects.annotate(nb_messages=Count('messages')).order_by('-debut', '-id')
    filter_status = (request.query_params.get('status') or 'all').lower()
    if filter_status == 'open':
        qs = qs.filter(en_cours=True)
    elif filter_status == 'closed':
        qs = qs.filter(en_cours=False)

    open_count, closed_count = _incident_counts()
    serializer = IncidentSerializer(qs, many=True, context={'profil': profil})
    return Response({
        'open_count': open_count,
        'closed_count': closed_count,
        'total_count': open_count + closed_count,
        'role': profil.role if profil else 'ADMIN',
        'role_display': profil.get_role_display() if profil else 'Administrateur',
        'incidents': serializer.data,
    })


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def incident_detail(request, pk):
    profil, err = _check_incident_access(request.user)
    if err is not None:
        return err

    incident = get_object_or_404(
        Incident.objects.prefetch_related('messages', 'alertes'),
        pk=pk,
    )
    return Response(IncidentDetailSerializer(incident, context={'profil': profil}).data)


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def incident_ack(request, pk):
    """Acquitte un incident selon le rôle déterminé côté serveur.

    - Requiert un profil Operateur (403 sinon).
    - Empêche une seconde modification si ce rôle a déjà acquitté (Mission 2).
    - Un ACK ne clôture jamais l'incident.
    """
    profil = _get_profil(request.user)
    if profil is None:
        return Response(
            {'detail': 'Profil opérateur requis pour acquitter un incident.'},
            status=status.HTTP_403_FORBIDDEN,
        )

    incident = get_object_or_404(Incident, pk=pk)
    n = ROLE_TO_NUM[profil.role]
    ack_field = f'ack{n}'
    msg_field = f'message{n}'
    at_field = f'ack{n}_at'
    by_field = f'ack{n}_by'

    if getattr(incident, ack_field):
        return Response(
            {'detail': f'Le rôle {profil.get_role_display()} a déjà acquitté cet incident.'},
            status=status.HTTP_403_FORBIDDEN,
        )

    message = (request.data.get('message') or '').strip()
    now = timezone.now()
    author_name = request.user.get_full_name() or request.user.username

    setattr(incident, ack_field, True)
    setattr(incident, msg_field, message)
    setattr(incident, at_field, now)
    setattr(incident, by_field, author_name)
    incident.save(update_fields=[ack_field, msg_field, at_field, by_field])

    # Un ACK simple ne crée PAS de message dans la discussion (règle métier #3).
    incident.refresh_from_db()
    return Response(IncidentDetailSerializer(incident, context={'profil': profil}).data)


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def incident_messages(request, pk):
    """Publie un message dans la discussion.

    - Seuls les opérateurs (TECH, MANAGER, CEO) peuvent envoyer des messages
      (l'administrateur consulte uniquement).
    - Aucun message ne peut être envoyé sur un incident déjà clôturé.
    - Envoyer un message vaut automatiquement ACK pour le rôle de l'opérateur
      (sans écraser un ACK déjà enregistré).
    """
    profil = _get_profil(request.user)
    if request.user.is_staff or profil is None:
        return Response(
            {
                'detail': (
                    "Seuls les opérateurs (TECH, MANAGER, CEO) peuvent envoyer des messages. "
                    "L'administrateur consulte uniquement la discussion."
                )
            },
            status=status.HTTP_403_FORBIDDEN,
        )

    incident = get_object_or_404(Incident, pk=pk)
    if not incident.en_cours:
        return Response(
            {'detail': "Impossible d'envoyer un message sur un incident déjà clôturé."},
            status=status.HTTP_403_FORBIDDEN,
        )

    contenu = (request.data.get('contenu') or request.data.get('message') or '').strip()
    if not contenu:
        return Response(
            {'detail': 'Le contenu du message ne peut pas être vide.'},
            status=status.HTTP_400_BAD_REQUEST,
        )

    author_name = request.user.get_full_name() or request.user.username
    role_label = profil.role
    est_ack = False

    if profil.role in ROLE_TO_NUM:
        n = ROLE_TO_NUM[profil.role]
        ack_field = f'ack{n}'
        msg_field = f'message{n}'
        at_field = f'ack{n}_at'
        by_field = f'ack{n}_by'
        if not getattr(incident, ack_field):
            setattr(incident, ack_field, True)
            setattr(incident, msg_field, contenu)
            setattr(incident, at_field, timezone.now())
            setattr(incident, by_field, author_name)
            incident.save(update_fields=[ack_field, msg_field, at_field, by_field])
            est_ack = True

    msg = MessageIncident.objects.create(
        incident=incident,
        auteur=request.user,
        auteur_nom=author_name,
        role=role_label,
        contenu=contenu,
        est_ack=est_ack,
    )
    incident.refresh_from_db()
    payload = MessageIncidentSerializer(msg).data
    payload['incident'] = IncidentDetailSerializer(incident, context={'profil': profil}).data
    return Response(payload, status=status.HTTP_201_CREATED)


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def incident_close(request, pk):
    """La clôture manuelle est désactivée : un incident se termine uniquement via le capteur DHT."""
    _, err = _check_incident_access(request.user)
    if err is not None:
        return err
    return Response(
        {
            'detail': (
                "La clôture manuelle est désactivée : un incident se termine automatiquement "
                "dès le retour de la température dans la plage autorisée."
            )
        },
        status=status.HTTP_403_FORBIDDEN,
    )


# ---------------------------------------------------------------------------
# Administration (IsAdminUser -> 403 pour les non-admins)
# ---------------------------------------------------------------------------

@api_view(['GET', 'POST'])
@permission_classes([IsAuthenticated, IsAdminUser])
def admin_users(request):
    if request.method == 'GET':
        users = User.objects.select_related('operateur').order_by('id')
        return Response({'users': [serialize_user(u) for u in users]})

    serializer = UserCreateSerializer(data=request.data)
    if not serializer.is_valid():
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)
    user = serializer.save()
    return Response(serialize_user(user), status=status.HTTP_201_CREATED)


@api_view(['DELETE'])
@permission_classes([IsAuthenticated, IsAdminUser])
def admin_user_delete(request, pk):
    target = get_object_or_404(User, pk=pk)
    if target.pk == request.user.pk:
        return Response(
            {'detail': 'Impossible de supprimer votre propre compte administrateur.'},
            status=status.HTTP_400_BAD_REQUEST,
        )
    target.delete()
    return Response(status=status.HTTP_204_NO_CONTENT)


@api_view(['GET', 'PUT'])
@permission_classes([IsAuthenticated, IsAdminUser])
def admin_config(request):
    cfg = Configuration.get_active()
    if request.method == 'GET':
        return Response(ConfigurationSerializer(cfg).data)

    serializer = ConfigurationSerializer(cfg, data=request.data, partial=True)
    if not serializer.is_valid():
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)
    serializer.save()
    return Response(serializer.data)


# ---------------------------------------------------------------------------
# Commande LED ESP8266 via MQTT
# ---------------------------------------------------------------------------

@api_view(['POST'])
@permission_classes([IsAuthenticated])
def led_control(request, state):
    """Publie une commande ON/OFF vers l'ESP8266 via RabbitMQ (pont MQTT)."""
    try:
        cmd = publish_led_command(state)
        return Response({'status': 'ok', 'led': cmd})
    except ValueError as exc:
        return Response({'status': 'error', 'detail': str(exc)}, status=status.HTTP_400_BAD_REQUEST)
    except Exception as exc:
        return Response(
            {'status': 'error', 'detail': f'Broker RabbitMQ indisponible : {exc}'},
            status=status.HTTP_503_SERVICE_UNAVAILABLE,
        )
