import os

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from DHT.models import Configuration, Operateur

User = get_user_model()

DEMO_ACCOUNTS = [
    {
        'username': 'admin',
        'password': 'admin123',
        'first_name': 'Admin',
        'last_name': 'Système',
        'email': 'admin@coldchain.local',
        'is_staff': True,
        'is_superuser': True,
        'role': None,
        'telephone': '+212600000000',
    },
    {
        'username': 'tech',
        'password': 'tech123',
        'first_name': 'Yassine',
        'last_name': 'Amrani',
        'email': 'tech@coldchain.local',
        'is_staff': False,
        'is_superuser': False,
        'role': Operateur.Role.TECH,
        'telephone': '+212600000001',
    },
    {
        'username': 'manager',
        'password': 'manager123',
        'first_name': 'Oussama',
        'last_name': 'Bedlou',
        'email': 'manager@coldchain.local',
        'is_staff': False,
        'is_superuser': False,
        'role': Operateur.Role.MANAGER,
        'telephone': '+212600000002',
    },
    {
        'username': 'ceo',
        'password': 'ceo123',
        'first_name': 'Directeur',
        'last_name': 'Labo',
        'email': 'ceo@coldchain.local',
        'is_staff': False,
        'is_superuser': False,
        'role': Operateur.Role.CEO,
        'telephone': '+212600000003',
    },
]


def mot_de_passe(spec):
    """Mot de passe venant de l'environnement ; celui de démonstration ne sert qu'en local."""
    variable = f"COLDCHAIN_MDP_{spec['username'].upper()}"
    valeur = os.environ.get(variable, '').strip()
    if valeur:
        return valeur
    if not settings.DEBUG:
        raise CommandError(f'{variable} est obligatoire quand DJANGO_DEBUG=False.')
    return spec['password']


class Command(BaseCommand):
    help = "Initialise de manière idempotente la configuration et les comptes Cold Chain."

    def add_arguments(self, parser):
        parser.add_argument(
            '--reset-passwords',
            action='store_true',
            help="Réinitialise aussi les mots de passe des comptes existants.",
        )

    @transaction.atomic  # tout ou rien : jamais de compte sans mot de passe
    def handle(self, *args, **options):
        reset_passwords = options['reset_passwords']
        cfg = Configuration.get_active()
        self.stdout.write(
            f"Configuration active : {cfg.seuil_min}°C .. {cfg.seuil_max}°C "
            f"(intervalle {cfg.intervalle_mesure_min} min)"
        )

        for spec in DEMO_ACCOUNTS:
            user, created = User.objects.get_or_create(
                username=spec['username'],
                defaults={
                    'first_name': spec['first_name'],
                    'last_name': spec['last_name'],
                    'email': spec['email'],
                    'is_staff': spec['is_staff'],
                    'is_superuser': spec['is_superuser'],
                },
            )
            updated = False
            if created or reset_passwords:
                user.set_password(mot_de_passe(spec))
                updated = True
            if not user.first_name and spec['first_name']:
                user.first_name = spec['first_name']
                updated = True
            if not user.last_name and spec['last_name']:
                user.last_name = spec['last_name']
                updated = True
            if not user.email and spec['email']:
                user.email = spec['email']
                updated = True
            if user.is_staff != spec['is_staff']:
                user.is_staff = spec['is_staff']
                updated = True
            if user.is_superuser != spec['is_superuser']:
                user.is_superuser = spec['is_superuser']
                updated = True
            if updated:
                user.save()

            if spec['role']:
                Operateur.objects.get_or_create(
                    user=user,
                    defaults={
                        'role': spec['role'],
                        'telephone': spec['telephone'],
                    },
                )

            state = 'créé' if created else ('mis à jour' if updated else 'existant')
            self.stdout.write(f" - {spec['username']} ({spec['role'] or 'ADMIN'}) : {state}")

        self.stdout.write(self.style.SUCCESS("Initialisation Cold Chain terminée."))
