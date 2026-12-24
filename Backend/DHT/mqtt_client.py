import json
import logging
import time

from django.conf import settings
from django.db import close_old_connections, transaction

from .serializers import DHT11serialize
from .services import traiter_mesure

try:
    import pika
except ImportError:
    pika = None

logger = logging.getLogger(__name__)


def mqtt_topic_to_routing_key(topic: str) -> str:
    """Convertit un topic MQTT (ex. 'iot/dht11/data') en clé de routage AMQP RabbitMQ ('iot.dht11.data')."""
    return (topic or '').strip('/').replace('/', '.')


def _connection_parameters():
    if pika is None:
        raise RuntimeError("Le paquet pika n'est pas installé (pip install pika).")
    credentials = pika.PlainCredentials(settings.RABBITMQ_USER, settings.RABBITMQ_PASSWORD)
    return pika.ConnectionParameters(
        host=settings.RABBITMQ_HOST,
        port=settings.RABBITMQ_PORT,
        virtual_host=settings.RABBITMQ_VHOST,
        credentials=credentials,
        heartbeat=60,
        blocked_connection_timeout=30,
    )


def publish_led_command(state: str) -> str:
    """Publie ON ou OFF vers l'ESP8266 via l'exchange AMQP amq.topic de RabbitMQ (ponté en MQTT)."""
    if pika is None:
        raise RuntimeError("Le paquet pika n'est pas installé (pip install pika).")

    cmd = (state or '').strip().upper()
    if cmd == '1':
        cmd = 'ON'
    elif cmd == '0':
        cmd = 'OFF'
    if cmd not in ('ON', 'OFF'):
        raise ValueError("L'état doit être ON, OFF, 1 ou 0.")

    routing_key = mqtt_topic_to_routing_key(settings.MQTT_TOPIC_LED)
    connection = pika.BlockingConnection(_connection_parameters())
    try:
        channel = connection.channel()
        channel.basic_publish(
            exchange=settings.RABBITMQ_EXCHANGE,
            routing_key=routing_key,
            body=cmd.encode('utf-8'),
            properties=pika.BasicProperties(delivery_mode=2),
        )
    finally:
        if connection.is_open:
            connection.close()

    logger.info(
        "Commande LED publiée via RabbitMQ %s:%s (%s / %s) -> %s",
        settings.RABBITMQ_HOST,
        settings.RABBITMQ_PORT,
        settings.RABBITMQ_EXCHANGE,
        routing_key,
        cmd,
    )
    return cmd


def process_mqtt_payload(payload_bytes: bytes):
    """Valide et enregistre un message JSON reçu depuis RabbitMQ (pont MQTT), puis exécute traiter_mesure()."""
    try:
        raw = payload_bytes.decode('utf-8')
        data = json.loads(raw)
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        logger.error("Payload MQTT invalide (JSON illisible) : %s", exc)
        return None

    if not isinstance(data, dict):
        logger.error("Payload MQTT ignoré (objet JSON attendu) : %r", data)
        return None

    serializer = DHT11serialize(data=data)
    if not serializer.is_valid():
        logger.error("Payload MQTT refusé par la validation : %s", serializer.errors)
        return None

    close_old_connections()
    try:
        with transaction.atomic():
            mesure = serializer.save()
            traiter_mesure(mesure)
        logger.info(
            "Mesure MQTT enregistrée id=%s temp=%s hum=%s",
            mesure.id,
            mesure.temp,
            mesure.hum,
        )
        return mesure
    except Exception:
        logger.exception("Erreur lors du traitement MQTT de la mesure : %r", data)
        return None
    finally:
        close_old_connections()


def run_mqtt_listener():
    """Consomme la file durable RabbitMQ liée au topic MQTT `iot/dht11/data`."""
    if pika is None:
        raise RuntimeError("Le paquet pika n'est pas installé (pip install pika).")

    routing_key = mqtt_topic_to_routing_key(settings.MQTT_TOPIC_DATA)
    queue_name = settings.RABBITMQ_QUEUE
    exchange_name = settings.RABBITMQ_EXCHANGE

    while True:
        connection = None
        try:
            logger.info(
                "Connexion à RabbitMQ %s:%s (queue=%s, exchange=%s, key=%s)...",
                settings.RABBITMQ_HOST,
                settings.RABBITMQ_PORT,
                queue_name,
                exchange_name,
                routing_key,
            )
            connection = pika.BlockingConnection(_connection_parameters())
            channel = connection.channel()
            channel.queue_declare(queue=queue_name, durable=True)
            channel.queue_bind(queue=queue_name, exchange=exchange_name, routing_key=routing_key)
            channel.basic_qos(prefetch_count=1)

            def _on_message(ch, method, properties, body):
                try:
                    process_mqtt_payload(body)
                finally:
                    ch.basic_ack(delivery_tag=method.delivery_tag)

            channel.basic_consume(queue=queue_name, on_message_callback=_on_message, auto_ack=False)
            logger.info("Worker RabbitMQ prêt : écoute de %s (MQTT topic %s)", queue_name, settings.MQTT_TOPIC_DATA)
            channel.start_consuming()
        except KeyboardInterrupt:
            logger.info("Arrêt demandé du worker RabbitMQ.")
            break
        except Exception as exc:
            logger.warning("Connexion RabbitMQ interrompue (%s). Reconnexion dans 3s...", exc)
            time.sleep(3)
        finally:
            if connection is not None and connection.is_open:
                try:
                    connection.close()
                except Exception:
                    pass
