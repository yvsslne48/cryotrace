FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    MQTT_BROKER=rabbitmq \
    MQTT_PORT=1883 \
    MQTT_TOPIC_DATA=iot/dht11/data \
    SIM_INTERVAL=1200

WORKDIR /app

COPY simulate_sensor.py .

CMD ["python", "-u", "simulate_sensor.py", "--transport", "mqtt", "--loop", "--esp-format"]
