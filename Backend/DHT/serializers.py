from datetime import timedelta

from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework import serializers

from .models import AlerteEnvoyee, Configuration, Dht11, Incident, MessageIncident, Operateur
from .services import niveau_alerte, roles_a_alerter

User = get_user_model()

# Accepte à la fois le format TP (temp/hum) et le format ESP8266 (temperature_c/humidity_pct)
NOMS_DU_CAPTEUR = {'temperature_c': 'temp', 'humidity_pct': 'hum'}
ROLE_TO_NUM = {'TECH': 1, 'MANAGER': 2, 'CEO': 3}
GRAVE_THRESHOLD_SECONDS = 10 * 3600  # > 10 heures => grave (point rouge)


def format_duree(delta):
    if delta is None:
        return None
    total_seconds = int(delta.total_seconds())
    if total_seconds < 0:
        total_seconds = 0
    heures, reste = divmod(total_seconds, 3600)
    minutes, secondes = divmod(reste, 60)
    if heures > 0:
        return f"{heures} h {minutes:02d} min {secondes:02d} s"
    if minutes > 0:
        return f"{minutes} min {secondes:02d} s"
    return f"{secondes} s"


def _duree_effective(obj: Incident) -> timedelta:
    if obj.duree is not None:
        return obj.duree
    end = obj.fin or timezone.now()
    delta = end - obj.debut
    return delta if delta.total_seconds() >= 0 else timedelta(0)


class DHT11serialize(serializers.ModelSerializer):
    class Meta:
        model = Dht11
        fields = '__all__'
        extra_kwargs = {
            'temp': {'required': False, 'allow_null': True},
            'hum': {'required': False, 'allow_null': True},
        }

    def to_internal_value(self, data):
        if hasattr(data, 'items'):
            donnees = dict(data.items())
            for nom_capteur, nom_tp in NOMS_DU_CAPTEUR.items():
                if nom_capteur in donnees and nom_tp not in donnees:
                    donnees[nom_tp] = donnees[nom_capteur]
            data = donnees
        return super().to_internal_value(data)


class ConfigurationSerializer(serializers.ModelSerializer):
    class Meta:
        model = Configuration
        fields = ['id', 'seuil_min', 'seuil_max', 'intervalle_mesure_min', 'modifie_le']
        read_only_fields = ['id', 'modifie_le']

    def validate(self, attrs):
        seuil_min = attrs.get('seuil_min', getattr(self.instance, 'seuil_min', 2.0))
        seuil_max = attrs.get('seuil_max', getattr(self.instance, 'seuil_max', 8.0))
        intervalle = attrs.get('intervalle_mesure_min', getattr(self.instance, 'intervalle_mesure_min', 20))
        if seuil_min >= seuil_max:
            raise serializers.ValidationError("Le seuil minimal doit être strictement inférieur au seuil maximal.")
        if intervalle < 1:
            raise serializers.ValidationError("L'intervalle de mesure doit être d'au moins 1 minute.")
        return attrs


class AlerteEnvoyeeSerializer(serializers.ModelSerializer):
    class Meta:
        model = AlerteEnvoyee
        fields = ['id', 'compteur', 'role', 'temperature', 'envoye_le']


class MessageIncidentSerializer(serializers.ModelSerializer):
    class Meta:
        model = MessageIncident
        fields = ['id', 'incident', 'auteur', 'auteur_nom', 'role', 'contenu', 'est_ack', 'cree_le']
        read_only_fields = ['id', 'incident', 'auteur', 'auteur_nom', 'role', 'est_ack', 'cree_le']


class IncidentSerializer(serializers.ModelSerializer):
    duree_secondes = serializers.SerializerMethodField()
    duree_affichage = serializers.SerializerMethodField()
    est_grave = serializers.SerializerMethodField()
    niveau_alerte = serializers.SerializerMethodField()
    roles_alertes = serializers.SerializerMethodField()
    messages_count = serializers.SerializerMethodField()
    user_has_acked = serializers.SerializerMethodField()
    user_can_ack = serializers.SerializerMethodField()

    class Meta:
        model = Incident
        fields = [
            'id',
            'debut',
            'fin',
            'en_cours',
            'temperature_min',
            'temperature_max',
            'compteur',
            'niveau_alerte',
            'roles_alertes',
            'est_grave',
            'ack1', 'ack2', 'ack3',
            'ack1_at', 'ack2_at', 'ack3_at',
            'ack1_by', 'ack2_by', 'ack3_by',
            'message1', 'message2', 'message3',
            'duree',
            'duree_secondes',
            'duree_affichage',
            'cloture_manuelle',
            'messages_count',
            'user_has_acked',
            'user_can_ack',
        ]

    def _get_profil(self):
        return self.context.get('profil')

    def get_duree_secondes(self, obj):
        return _duree_effective(obj).total_seconds()

    def get_duree_affichage(self, obj):
        return format_duree(_duree_effective(obj))

    def get_est_grave(self, obj):
        return _duree_effective(obj).total_seconds() > GRAVE_THRESHOLD_SECONDS

    def get_niveau_alerte(self, obj):
        return niveau_alerte(obj.compteur or 1)

    def get_roles_alertes(self, obj):
        return [str(r) for r in roles_a_alerter(obj.compteur or 1)]

    def get_messages_count(self, obj):
        if hasattr(obj, 'nb_messages'):
            return obj.nb_messages
        return obj.messages.count()

    def get_user_has_acked(self, obj):
        profil = self._get_profil()
        if not profil or profil.role not in ROLE_TO_NUM:
            return False
        return bool(getattr(obj, f"ack{ROLE_TO_NUM[profil.role]}"))

    def get_user_can_ack(self, obj):
        profil = self._get_profil()
        if not profil or profil.role not in ROLE_TO_NUM:
            return False
        return not bool(getattr(obj, f"ack{ROLE_TO_NUM[profil.role]}"))


class IncidentDetailSerializer(IncidentSerializer):
    messages = MessageIncidentSerializer(many=True, read_only=True)
    alertes = AlerteEnvoyeeSerializer(many=True, read_only=True)

    class Meta(IncidentSerializer.Meta):
        fields = IncidentSerializer.Meta.fields + ['messages', 'alertes']


def serialize_user(user):
    profil = getattr(user, 'operateur', None)
    return {
        'id': user.id,
        'username': user.username,
        'first_name': user.first_name,
        'last_name': user.last_name,
        'full_name': user.get_full_name() or user.username,
        'email': user.email,
        'is_staff': user.is_staff,
        'is_superuser': user.is_superuser,
        'is_active': user.is_active,
        'date_joined': user.date_joined.isoformat() if user.date_joined else None,
        'role': profil.role if profil else ('ADMIN' if user.is_staff else None),
        'role_display': profil.get_role_display() if profil else ('Administrateur' if user.is_staff else 'Sans profil'),
        'has_operateur_profile': profil is not None,
        'telephone': profil.telephone if profil else '',
        'chat_id_telegram': profil.chat_id_telegram if profil else '',
        'has_telegram_token': bool(profil.token_telegram) if profil else False,
    }


class UserCreateSerializer(serializers.Serializer):
    username = serializers.CharField(max_length=150)
    password = serializers.CharField(write_only=True, min_length=4)
    first_name = serializers.CharField(max_length=150, required=False, allow_blank=True, default='')
    last_name = serializers.CharField(max_length=150, required=False, allow_blank=True, default='')
    email = serializers.EmailField(required=False, allow_blank=True, default='')
    is_staff = serializers.BooleanField(required=False, default=False)
    role = serializers.ChoiceField(
        choices=[('', 'Aucun'), ('TECH', 'Technical Fridge Manager'), ('MANAGER', 'Fridge Manager'), ('CEO', 'CEO')],
        required=False,
        allow_blank=True,
        allow_null=True,
        default='',
    )
    telephone = serializers.CharField(max_length=25, required=False, allow_blank=True, default='')
    token_telegram = serializers.CharField(max_length=200, required=False, allow_blank=True, default='')
    chat_id_telegram = serializers.CharField(max_length=50, required=False, allow_blank=True, default='')

    def validate_username(self, value):
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError("Le nom d'utilisateur est obligatoire.")
        if User.objects.filter(username=cleaned).exists():
            raise serializers.ValidationError("Ce nom d'utilisateur existe déjà.")
        return cleaned

    def validate_role(self, value):
        role = (value or '').strip()
        if role and Operateur.objects.filter(role=role).exists():
            raise serializers.ValidationError(
                f"Un compte possède déjà le rôle {role}. Supprimez-le d'abord pour libérer ce rôle."
            )
        return role

    def create(self, validated_data):
        role = validated_data.pop('role', '') or ''
        telephone = validated_data.pop('telephone', '')
        token_telegram = validated_data.pop('token_telegram', '')
        chat_id_telegram = validated_data.pop('chat_id_telegram', '')
        is_staff = validated_data.pop('is_staff', False)

        user = User.objects.create_user(
            username=validated_data['username'],
            password=validated_data['password'],
            first_name=validated_data.get('first_name', ''),
            last_name=validated_data.get('last_name', ''),
            email=validated_data.get('email', ''),
            is_staff=is_staff,
        )
        if role:
            Operateur.objects.create(
                user=user,
                role=role,
                telephone=telephone,
                token_telegram=token_telegram,
                chat_id_telegram=chat_id_telegram,
            )
        return user
