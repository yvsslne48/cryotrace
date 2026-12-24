#!/bin/sh
set -e

if [ "${1:-web}" = "web" ]; then
    python manage.py migrate --noinput
    python manage.py init_coldchain
    exec gunicorn projet.wsgi:application --bind 0.0.0.0:8000 --workers 2 --threads 4
else
    exec "$@"
fi
