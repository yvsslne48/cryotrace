from django.conf import settings
from django.db import models


class Dht11(models.Model):
    temp = models.FloatField(null=True, blank=True)
    hum = models.FloatField(null=True, blank=True)
    dt = models.DateTimeField(auto_now_add=True, null=True)

    class Meta:
        ordering = ['-dt', '-id']

    def __str__(self):
        return f"Dht11(temp={self.temp}, hum={self.hum}, dt={self.dt})"


class Configuration(models.Model):
    seuil_min = models.FloatField(default=2.0)
    seuil_max = models.FloatField(default=8.0)
    intervalle_mesure_min = models.IntegerField(default=20)
    modifie_le = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "Configuration"
        verbose_name_plural = "Configuration"

    @classmethod
    def get_active(cls):
        cfg, _ = cls.objects.get_or_create(
            pk=1,
            defaults={
                'seuil_min': getattr(settings, 'SEUIL_MIN', 2.0),
                'seuil_max': getattr(settings, 'SEUIL_MAX', 8.0),
                'intervalle_mesure_min': 20,
            },
        )
        return cfg

    def __str__(self):
        return f"Seuils [{self.seuil_min}°C .. {self.seuil_max}°C] / {self.intervalle_mesure_min} min"


class Operateur(models.Model):
    class Role(models.TextChoices):
        TECH = 'TECH', 'Technical Fridge Manager'
        MANAGER = 'MANAGER', 'Fridge Manager'
        CEO = 'CEO', 'CEO'

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='operateur',
    )
    role = models.CharField(
        max_length=10,
        choices=Role.choices,
        unique=True,
    )
    telephone = models.CharField(max_length=25, blank=True)
    token_telegram = models.CharField(max_length=200, blank=True)
    chat_id_telegram = models.CharField(max_length=50, blank=True)

    def __str__(self):
        return f"{self.user.username} ({self.get_role_display()})"


class Incident(models.Model):
    debut = models.DateTimeField()
    fin = models.DateTimeField(null=True, blank=True)
    en_cours = models.BooleanField(default=True)
    temperature_min = models.FloatField()
    temperature_max = models.FloatField()
    compteur = models.PositiveIntegerField(default=1)

    ack1 = models.BooleanField(default=False)
    ack2 = models.BooleanField(default=False)
    ack3 = models.BooleanField(default=False)

    ack1_at = models.DateTimeField(null=True, blank=True)
    ack2_at = models.DateTimeField(null=True, blank=True)
    ack3_at = models.DateTimeField(null=True, blank=True)

    ack1_by = models.CharField(max_length=150, blank=True)
    ack2_by = models.CharField(max_length=150, blank=True)
    ack3_by = models.CharField(max_length=150, blank=True)

    message1 = models.TextField(blank=True)
    message2 = models.TextField(blank=True)
    message3 = models.TextField(blank=True)

    duree = models.DurationField(null=True, blank=True)
    cloture_manuelle = models.BooleanField(default=False)

    class Meta:
        ordering = ['-debut', '-id']

    def cloturer(self, instant):
        if self.en_cours:
            self.fin = instant
            self.duree = instant - self.debut
            self.en_cours = False
            self.save()

    def __str__(self):
        etat = 'En cours' if self.en_cours else 'Clôturé'
        return f"Incident #{self.pk} [{etat}] (c={self.compteur}, {self.temperature_min}..{self.temperature_max} °C)"


class AlerteEnvoyee(models.Model):
    incident = models.ForeignKey(
        Incident,
        on_delete=models.CASCADE,
        related_name='alertes',
    )
    compteur = models.PositiveIntegerField()
    role = models.CharField(max_length=10, choices=Operateur.Role.choices)
    temperature = models.FloatField()
    envoye_le = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-envoye_le', '-id']

    def __str__(self):
        return f"Alerte #{self.incident_id} c={self.compteur} -> {self.role} ({self.temperature} °C)"


class MessageIncident(models.Model):
    incident = models.ForeignKey(
        Incident,
        on_delete=models.CASCADE,
        related_name='messages',
    )
    auteur = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
    )
    auteur_nom = models.CharField(max_length=150)
    role = models.CharField(max_length=30, blank=True)
    contenu = models.TextField()
    est_ack = models.BooleanField(default=False)
    cree_le = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['cree_le', 'id']

    def __str__(self):
        return f"[{self.incident_id}] {self.auteur_nom}: {self.contenu[:40]}"
