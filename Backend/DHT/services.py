import logging
import math
from datetime import timedelta

import telebot
from django.conf import settings
from django.core.mail import send_mail
from django.utils import timezone

from .models import AlerteEnvoyee, Configuration, Dht11, Incident, Operateur

logger = logging.getLogger(__name__)


def roles_a_alerter(compteur: int) -> list[str]:
    """Règles d'escalade Cold Chain basées sur le compteur de relevés hors plage (20 min).

    - Technicien (TECH) : alerté tout le temps dès compteur = 1
    - Manager (MANAGER) : alerté 1 h après (compteur >= 4) si l'incident n'est pas clôturé
    - Directeur (CEO) : alerté 2 h après (compteur >= 7) si l'incident n'est pas clôturé
    """
    roles = []
    if compteur >= 1:
        roles.append(Operateur.Role.TECH)
    if compteur >= 4:
        roles.append(Operateur.Role.MANAGER)
    if compteur >= 7:
        roles.append(Operateur.Role.CEO)
    return roles


def niveau_alerte(compteur: int) -> int:
    if compteur >= 7:
        return 3
    if compteur >= 4:
        return 2
    return 1


def envoyer_email(message: str, recipients: list[str] | None = None):
    """Envoie l'alerte par e-mail sans bloquer la sauvegarde de la mesure."""
    dest = recipients if recipients else settings.ALERTE_DESTINATAIRES
    if not dest:
        return
    try:
        send_mail(
            subject="Alerte Temperature — Cold Chain",
            message=message,
            from_email=settings.EMAIL_EXPEDITEUR,
            recipient_list=dest,
            fail_silently=False,
        )
        logger.warning("Alerte envoyée par e-mail à %s", ", ".join(dest))
    except Exception as erreur:
        logger.error("Échec de l'envoi e-mail : %s", erreur)


def envoyer_telegram(message: str, token: str | None = None, chat_id: str | None = None):
    """Envoie l'alerte sur Telegram si configuré, sans bloquer la mesure."""
    tk = token or settings.TELEGRAM_TOKEN
    cid = chat_id or settings.TELEGRAM_CHAT_ID
    if not tk or not cid:
        return
    try:
        bot = telebot.TeleBot(tk)
        bot.send_message(cid, message)
        logger.warning("Alerte envoyée sur Telegram (chat_id=%s)", cid)
    except Exception as erreur:
        logger.error("Échec de l'envoi Telegram : %s", erreur)


def _notifier_escalade(incident: Incident, temperature: float, cfg: Configuration):
    """Envoie et journalise les alertes selon le compteur d'escalade de l'incident."""
    target_roles = roles_a_alerter(incident.compteur)
    operateurs = {
        op.role: op
        for op in Operateur.objects.select_related('user').filter(role__in=target_roles)
    }
    niveau = niveau_alerte(incident.compteur)

    for role in target_roles:
        op = operateurs.get(role)
        label = op.get_role_display() if op else role
        message = (
            f"Alerte Cold Chain [Niveau {niveau} - {label}] ! "
            f"Incident #{incident.pk} (compteur={incident.compteur}).\n"
            f"Température mesurée : {temperature} °C "
            f"(plage normale : {cfg.seuil_min} °C à {cfg.seuil_max} °C)."
        )
        recipients = [op.user.email] if (op and op.user and op.user.email) else None
        envoyer_email(message, recipients=recipients)
        envoyer_telegram(
            message,
            token=(op.token_telegram if op and op.token_telegram else None),
            chat_id=(op.chat_id_telegram if op and op.chat_id_telegram else None),
        )
        AlerteEnvoyee.objects.create(
            incident=incident,
            compteur=incident.compteur,
            role=role,
            temperature=temperature,
        )


def traiter_mesure(mesure: Dht11):
    """Logique métier Cold Chain : ouvre, met à jour (+compteur & escalade) ou clôture un incident.

    - Une mesure None ne modifie aucun état.
    - Plage normale inclusive : [seuil_min, seuil_max] (2 °C à 8 °C par défaut).
    - Une mesure normale clôture l'incident ouvert sans entrer dans ses extrêmes.
    """
    t = mesure.temp
    if t is None:
        return None

    cfg = Configuration.get_active()
    instant = mesure.dt or timezone.now()
    incident = Incident.objects.filter(en_cours=True).first()

    if t < cfg.seuil_min or t > cfg.seuil_max:
        if incident is None:
            incident = Incident.objects.create(
                debut=instant,
                temperature_min=t,
                temperature_max=t,
                compteur=1,
            )
        else:
            incident.temperature_min = min(incident.temperature_min, t)
            incident.temperature_max = max(incident.temperature_max, t)
            incident.compteur = (incident.compteur or 0) + 1
            incident.save(update_fields=['temperature_min', 'temperature_max', 'compteur'])
        _notifier_escalade(incident, t, cfg)
        return incident

    if incident is not None:
        incident.cloturer(instant)
    return incident


def predire_temperature(horizon_steps: int = 6):
    """Prédiction d'évolution de la température par régression linéaire pondérée."""
    cfg = Configuration.get_active()
    recent_qs = (
        Dht11.objects.filter(temp__isnull=False, dt__isnull=False)
        .order_by('-dt', '-id')[:24]
    )
    points = list(reversed(list(recent_qs)))

    if len(points) < 3:
        return {
            'disponible': False,
            'message': 'Au moins 3 mesures horodatées sont nécessaires pour générer une prédiction.',
            'horizon_minutes': horizon_steps * cfg.intervalle_mesure_min,
            'intervalle_min': cfg.intervalle_mesure_min,
            'tendance': 'stable',
            'pente_c_par_heure': 0.0,
            'risque_incident': False,
            'temps_avant_alerte_min': None,
            'fiabilite': 0.0,
            'predictions': [],
        }

    t0 = points[0].dt
    xs = [(p.dt - t0).total_seconds() / 60.0 for p in points]
    ys = [float(p.temp) for p in points]

    if xs[-1] - xs[0] < 0.01:
        step = float(cfg.intervalle_mesure_min)
        xs = [i * step for i in range(len(points))]

    n = len(points)
    weights = [0.6 + 0.4 * (i / max(n - 1, 1)) for i in range(n)]
    sum_w = sum(weights)
    mean_x = sum(w * x for w, x in zip(weights, xs)) / sum_w
    mean_y = sum(w * y for w, y in zip(weights, ys)) / sum_w

    denom = sum(w * (x - mean_x) ** 2 for w, x in zip(weights, xs))
    if denom < 1e-9:
        slope = 0.0
        intercept = mean_y
    else:
        slope = sum(w * (x - mean_x) * (y - mean_y) for w, x, y in zip(weights, xs, ys)) / denom
        intercept = mean_y - slope * mean_x

    ss_res = sum(w * (y - (intercept + slope * x)) ** 2 for w, x, y in zip(weights, xs, ys))
    ss_tot = sum(w * (y - mean_y) ** 2 for w, y in zip(weights, ys))
    sigma = math.sqrt(ss_res / sum_w) if sum_w > 0 else 0.0
    sigma = max(sigma, 0.25)

    r2 = 0.85 if ss_tot < 1e-6 else max(0.0, min(1.0, 1.0 - (ss_res / ss_tot)))
    sample_factor = min(1.0, n / 12.0)
    fiabilite = round(max(15.0, min(98.0, (0.35 + 0.65 * r2) * sample_factor * 100.0)), 1)

    pente_c_par_heure = round(slope * 60.0, 2)
    if pente_c_par_heure > 0.15:
        tendance = 'hausse'
    elif pente_c_par_heure < -0.15:
        tendance = 'baisse'
    else:
        tendance = 'stable'

    last_x = xs[-1]
    last_dt = points[-1].dt
    reg_last = intercept + slope * last_x
    anchor_offset = ys[-1] - reg_last

    predictions = []
    risque_incident = False
    temps_avant_alerte_min = None

    for k in range(1, horizon_steps + 1):
        delta_min = k * cfg.intervalle_mesure_min
        future_x = last_x + delta_min
        pred_raw = (intercept + slope * future_x) + anchor_offset * (0.75 ** k)
        pred = max(-40.0, min(80.0, round(pred_raw, 2)))
        spread = round(1.5 * sigma * math.sqrt(1.0 + 0.15 * k), 2)
        low = max(-40.0, round(pred - spread, 2))
        high = min(80.0, round(pred + spread, 2))
        hors_plage = pred < cfg.seuil_min or pred > cfg.seuil_max
        if hors_plage and not risque_incident:
            risque_incident = True
            temps_avant_alerte_min = delta_min
        predictions.append({
            'dt': (last_dt + timedelta(minutes=delta_min)).isoformat(),
            'horizon_min': delta_min,
            'temp_pred': pred,
            'temp_min': low,
            'temp_max': high,
            'hors_plage': hors_plage,
        })

    return {
        'disponible': True,
        'modele': 'Régression linéaire pondérée (fenêtre glissante 24 mesures)',
        'nb_mesures_analysees': n,
        'horizon_minutes': horizon_steps * cfg.intervalle_mesure_min,
        'intervalle_min': cfg.intervalle_mesure_min,
        'tendance': tendance,
        'pente_c_par_heure': pente_c_par_heure,
        'risque_incident': risque_incident,
        'temps_avant_alerte_min': temps_avant_alerte_min,
        'fiabilite': fiabilite,
        'seuil_min': cfg.seuil_min,
        'seuil_max': cfg.seuil_max,
        'predictions': predictions,
    }
