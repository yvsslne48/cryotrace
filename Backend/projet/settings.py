"""
Django settings for Cold Chain IoT Backend.
"""

import os
from pathlib import Path

import django
from django.core.exceptions import ImproperlyConfigured

BASE_DIR = Path(__file__).resolve().parent.parent

# Charge les secrets locaux depuis Backend/.env (jamais versionnés).
_fichier_env = BASE_DIR / '.env'
if _fichier_env.exists():
    for _ligne in _fichier_env.read_text(encoding='utf-8').splitlines():
        _ligne = _ligne.strip()
        if _ligne and not _ligne.startswith('#') and '=' in _ligne:
            _nom, _valeur = _ligne.split('=', 1)
            os.environ.setdefault(_nom.strip(), _valeur.strip().strip('"').strip("'"))

DEBUG = os.environ.get('DJANGO_DEBUG', 'True').lower() in ('1', 'true', 'yes')

_CLE_LOCALE = 'django-insecure-p9kbhy&b(9!(gi%hdjgrfvvj!fwz3b2(=(7mm+%i8-)bb&pxqa'
SECRET_KEY = os.environ.get('DJANGO_SECRET_KEY') or _CLE_LOCALE
if not DEBUG and SECRET_KEY == _CLE_LOCALE:
    raise ImproperlyConfigured('DJANGO_SECRET_KEY est obligatoire quand DJANGO_DEBUG=False.')

ALLOWED_HOSTS = [h.strip() for h in os.environ.get('DJANGO_ALLOWED_HOSTS', '*').split(',') if h.strip()]

# En local, le capteur peut poster ses mesures sans compte. En ligne, il faut être connecté.
MESURES_HTTP_PUBLIQUES = os.environ.get('MESURES_HTTP_PUBLIQUES', 'True').lower() in ('1', 'true', 'yes')

INSTALLED_APPS = [
    'django.contrib.admin',
    'django.contrib.auth',
    'django.contrib.contenttypes',
    'django.contrib.sessions',
    'django.contrib.messages',
    'django.contrib.staticfiles',
    'corsheaders',
    'rest_framework',
    'rest_framework.authtoken',
    'DHT',
]

MIDDLEWARE = [
    'corsheaders.middleware.CorsMiddleware',
    'django.middleware.security.SecurityMiddleware',
    'django.contrib.sessions.middleware.SessionMiddleware',
    'django.middleware.common.CommonMiddleware',
    'django.middleware.csrf.CsrfViewMiddleware',
    'django.contrib.auth.middleware.AuthenticationMiddleware',
    'django.contrib.messages.middleware.MessageMiddleware',
    'django.middleware.clickjacking.XFrameOptionsMiddleware',
]

ROOT_URLCONF = 'projet.urls'

TEMPLATES = [
    {
        'BACKEND': 'django.template.backends.django.DjangoTemplates',
        'DIRS': [],
        'APP_DIRS': True,
        'OPTIONS': {
            'context_processors': [
                'django.template.context_processors.request',
                'django.contrib.auth.context_processors.auth',
                'django.contrib.messages.context_processors.messages',
            ],
        },
    },
]

WSGI_APPLICATION = 'projet.wsgi.application'

DATA_DIR = Path(os.environ.get('DJANGO_DATA_DIR', BASE_DIR / 'data'))
DATA_DIR.mkdir(parents=True, exist_ok=True)

DATABASES = {
    'default': {
        'ENGINE': 'django.db.backends.sqlite3',
        'NAME': DATA_DIR / 'db.sqlite3',
        'OPTIONS': {
            'timeout': 20,
        },
    }
}

AUTH_PASSWORD_VALIDATORS = [
    {'NAME': 'django.contrib.auth.password_validation.UserAttributeSimilarityValidator'},
    {'NAME': 'django.contrib.auth.password_validation.MinimumLengthValidator'},
    {'NAME': 'django.contrib.auth.password_validation.CommonPasswordValidator'},
    {'NAME': 'django.contrib.auth.password_validation.NumericPasswordValidator'},
]

LANGUAGE_CODE = 'fr-fr'
TIME_ZONE = 'UTC'
USE_I18N = True
USE_TZ = True

STATIC_URL = 'static/'
DEFAULT_AUTO_FIELD = 'django.db.models.BigAutoField'

# CORS pour le frontend Angular (dev et Docker Nginx)
CORS_ALLOWED_ORIGINS = [
    'http://localhost:4200',
    'http://127.0.0.1:4200',
    'http://localhost',
    'http://127.0.0.1',
]
_extra_cors = os.environ.get('DJANGO_CORS_ALLOWED_ORIGINS', '')
if _extra_cors.strip():
    CORS_ALLOWED_ORIGINS.extend([o.strip() for o in _extra_cors.split(',') if o.strip()])
CORS_ALLOW_CREDENTIALS = True

# Django REST Framework : authentification Token + Session, accès protégé par défaut
REST_FRAMEWORK = {
    'DEFAULT_AUTHENTICATION_CLASSES': [
        'rest_framework.authentication.TokenAuthentication',
        'rest_framework.authentication.SessionAuthentication',
    ],
    'DEFAULT_PERMISSION_CLASSES': [
        'rest_framework.permissions.IsAuthenticated',
    ],
}


def _env(*noms, defaut=''):
    for nom in noms:
        if os.environ.get(nom, '').strip():
            return os.environ[nom].strip()
    return defaut


GMAIL_ADRESSE = _env('GMAIL_ADRESSE', 'SMTP_UTILISATEUR')
GMAIL_MOT_DE_PASSE_APPLICATION = _env('GMAIL_MOT_DE_PASSE_APPLICATION', 'SMTP_MOT_DE_PASSE').replace(' ', '')
EMAIL_EXPEDITEUR = _env('SMTP_EXPEDITEUR', defaut=GMAIL_ADRESSE or 'noreply@coldchain.local')

if GMAIL_ADRESSE and GMAIL_MOT_DE_PASSE_APPLICATION:
    _MAILER = {
        'BACKEND': 'django.core.mail.backends.smtp.EmailBackend',
        'OPTIONS': {
            'host': _env('SMTP_HOTE', defaut='smtp.gmail.com'),
            'port': int(_env('SMTP_PORT', defaut='587')),
            'use_tls': True,
            'username': GMAIL_ADRESSE,
            'password': GMAIL_MOT_DE_PASSE_APPLICATION,
            'timeout': 15,
        },
    }
else:
    _MAILER = {
        'BACKEND': 'django.core.mail.backends.console.EmailBackend',
        'OPTIONS': {},
    }

if django.VERSION >= (6, 1):
    MAILERS = {'default': _MAILER}
else:
    EMAIL_BACKEND = _MAILER['BACKEND']
    EMAIL_HOST = _MAILER['OPTIONS'].get('host', 'localhost')
    EMAIL_PORT = _MAILER['OPTIONS'].get('port', 25)
    EMAIL_USE_TLS = _MAILER['OPTIONS'].get('use_tls', False)
    EMAIL_HOST_USER = _MAILER['OPTIONS'].get('username', '')
    EMAIL_HOST_PASSWORD = _MAILER['OPTIONS'].get('password', '')
    EMAIL_TIMEOUT = _MAILER['OPTIONS'].get('timeout')

ALERTE_DESTINATAIRES = [
    a.strip() for a in _env('ALERTE_DESTINATAIRES', defaut=GMAIL_ADRESSE).split(',') if a.strip()
]

TELEGRAM_TOKEN = _env('TELEGRAM_TOKEN')
TELEGRAM_CHAT_ID = _env('TELEGRAM_CHAT_ID')

# Plage normale par défaut (Cold Chain : 2 °C à 8 °C inclus)
SEUIL_MIN = 2.0
SEUIL_MAX = 8.0

# RabbitMQ (plugin MQTT sur port 1883 pour DHT11 + AMQP 5672 pour Django via pika)
RABBITMQ_HOST = _env('RABBITMQ_HOST', 'MQTT_BROKER', defaut='127.0.0.1')
RABBITMQ_PORT = int(_env('RABBITMQ_PORT', defaut='5672'))
RABBITMQ_USER = _env('RABBITMQ_USER', defaut='coldchain')
RABBITMQ_PASSWORD = _env('RABBITMQ_PASSWORD', defaut='coldchain123')
RABBITMQ_VHOST = _env('RABBITMQ_VHOST', defaut='/')
RABBITMQ_EXCHANGE = _env('RABBITMQ_EXCHANGE', defaut='amq.topic')
RABBITMQ_QUEUE = _env('RABBITMQ_QUEUE', defaut='dht11_measurements')
MQTT_TOPIC_DATA = _env('MQTT_TOPIC_DATA', defaut='iot/dht11/data')
MQTT_TOPIC_LED = _env('MQTT_TOPIC_LED', defaut='iot/esp8266/led')

LOGGING = {
    'version': 1,
    'disable_existing_loggers': False,
    'handlers': {'console': {'class': 'logging.StreamHandler'}},
    'loggers': {'DHT': {'handlers': ['console'], 'level': 'INFO'}},
}
