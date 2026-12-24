from django.conf import settings
from django.core.management.base import BaseCommand

from DHT.mqtt_client import run_mqtt_listener


class Command(BaseCommand):
    help = "Lance le worker RabbitMQ (AMQP) qui écoute les mesures MQTT DHT11 et déclenche les incidents."

    def handle(self, *args, **options):
        self.stdout.write(
            f"Démarrage du worker RabbitMQ : host={settings.RABBITMQ_HOST}:{settings.RABBITMQ_PORT}, "
            f"queue={settings.RABBITMQ_QUEUE}, topic={settings.MQTT_TOPIC_DATA}"
        )
        run_mqtt_listener()
