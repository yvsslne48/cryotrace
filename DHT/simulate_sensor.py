#!/usr/bin/env python3
"""Simulateur du capteur ESP8266 + DHT11 pour Cold Chain (MQTT vers RabbitMQ, sans dépendance externe).

Utilise uniquement la bibliothèque standard Python (socket MQTT 3.1.1 / HTTP urllib).

Exemples :
    python simulate_sensor.py --temp 5.4 --hum 48
    python simulate_sensor.py --sequence
    python simulate_sensor.py --loop --interval 1200
    python simulate_sensor.py --transport http --temp 9.5
"""

import argparse
import json
import os
import random
import socket
import struct
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone

DEFAULT_BROKER = os.environ.get("MQTT_BROKER", "127.0.0.1")
DEFAULT_PORT = int(os.environ.get("MQTT_PORT", "1883"))
DEFAULT_TOPIC = os.environ.get("MQTT_TOPIC_DATA", "iot/dht11/data")
DEFAULT_USER = os.environ.get("MQTT_USERNAME", "")
DEFAULT_PASS = os.environ.get("MQTT_PASSWORD", "")
DEFAULT_URL = os.environ.get("API_URL", "http://127.0.0.1:8000/api/post")
DEFAULT_INTERVAL = float(os.environ.get("SIM_INTERVAL", "1200"))

TEST_SEQUENCE = [5.0, 9.0, 11.0, 1.0, 6.0, 2.0, 8.0, 9.0, None]


def _encode_remaining_length(length: int) -> bytes:
    out = bytearray()
    while True:
        encoded = length % 128
        length //= 128
        if length > 0:
            encoded |= 128
        out.append(encoded)
        if length == 0:
            break
    return bytes(out)


def _encode_utf8(value: str) -> bytes:
    raw = value.encode("utf-8")
    return struct.pack("!H", len(raw)) + raw


def build_mqtt_connect_packet(client_id: str, username: str = "", password: str = "", keepalive: int = 30) -> bytes:
    flags = 0x02  # Clean session
    payload = _encode_utf8(client_id)
    if username:
        flags |= 0x80
        payload += _encode_utf8(username)
        if password:
            flags |= 0x40
            payload += _encode_utf8(password)
    variable_header = _encode_utf8("MQTT") + bytes([4, flags]) + struct.pack("!H", keepalive)
    body = variable_header + payload
    return bytes([0x10]) + _encode_remaining_length(len(body)) + body


def build_mqtt_publish_packet(topic: str, message: bytes) -> bytes:
    body = _encode_utf8(topic) + message
    return bytes([0x30]) + _encode_remaining_length(len(body)) + body


def publish_mqtt(broker: str, port: int, topic: str, payload: dict, username: str = "", password: str = "") -> int:
    """Publie un message JSON QoS 0 en MQTT 3.1.1 via TCP (stdlib uniquement)."""
    raw_json = json.dumps(payload).encode("utf-8")
    client_id = f"dht-sim-{os.getpid()}-{random.randint(1000, 9999)}"
    connect_pkt = build_mqtt_connect_packet(client_id, username=username, password=password)
    publish_pkt = build_mqtt_publish_packet(topic, raw_json)
    disconnect_pkt = b"\xe0\x00"

    try:
        with socket.create_connection((broker, port), timeout=10) as sock:
            sock.sendall(connect_pkt)
            connack = sock.recv(4)
            if len(connack) < 4 or connack[0] != 0x20 or connack[3] != 0x00:
                code = connack[3] if len(connack) >= 4 else -1
                print(f"[MQTT ERR] CONNACK refusé par {broker}:{port} (code={code})", file=sys.stderr)
                return 1
            sock.sendall(publish_pkt)
            sock.sendall(disconnect_pkt)
        print(f"[MQTT OK] {broker}:{port} topic={topic} -> {raw_json.decode('utf-8')}")
        return 0
    except OSError as exc:
        print(f"[MQTT ERR] {broker}:{port}: {exc}", file=sys.stderr)
        return 1


def build_payload(temp, hum=50.0, device_id: str | None = None, seq: int = 1) -> dict:
    if device_id:
        return {
            "device_id": device_id,
            "seq": seq,
            "ts": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "temperature_c": temp,
            "humidity_pct": hum,
            "rssi_dbm": -62,
            "fw": "2.0.0-mqtt",
        }
    return {"temp": temp, "hum": hum}


def post_http(url: str, payload: dict) -> int:
    data = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=data,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            body = resp.read().decode("utf-8", errors="replace")
            print(f"[HTTP {resp.status}] POST {url} -> {json.dumps(payload)} | resp={body}")
            return 0 if resp.status in (200, 201) else 1
    except urllib.error.HTTPError as err:
        body = err.read().decode("utf-8", errors="replace")
        print(f"[HTTP ERR {err.code}] POST {url} -> {json.dumps(payload)} | resp={body}", file=sys.stderr)
        return 1
    except urllib.error.URLError as err:
        print(f"[HTTP CONN ERR] {url}: {err.reason}", file=sys.stderr)
        return 1


def send_reading(args, temp, hum, seq=1) -> int:
    device_id = "LAB1-FRIGO01-T1" if args.esp_format else None
    payload = build_payload(temp, hum, device_id=device_id, seq=seq)
    if args.transport == "mqtt":
        return publish_mqtt(
            args.broker,
            args.port,
            args.topic,
            payload,
            username=args.username,
            password=args.password,
        )
    return post_http(args.url, payload)


def run_sequence(args) -> int:
    print(f"Exécution de la séquence de test (TP Page 9) via {args.transport.upper()} :")
    print("5°C -> 9°C -> 11°C -> 1°C -> 6°C -> 2°C -> 8°C -> 9°C -> null")
    rc = 0
    for idx, temp in enumerate(TEST_SEQUENCE, start=1):
        if send_reading(args, temp, args.hum, seq=idx) != 0:
            rc = 1
        if idx < len(TEST_SEQUENCE) and args.delay > 0:
            time.sleep(args.delay)
    return rc


def run_loop(args) -> int:
    target = f"{args.broker}:{args.port} ({args.topic})" if args.transport == "mqtt" else args.url
    print(f"Envoi périodique ({args.transport.upper()}) toutes les {args.interval:.0f}s vers {target}.")
    seq = 1
    try:
        while True:
            temp = round(random.uniform(args.min_temp, args.max_temp), 2)
            hum = round(max(20.0, min(90.0, args.hum + random.uniform(-3.0, 3.0))), 1)
            send_reading(args, temp, hum, seq=seq)
            seq += 1
            time.sleep(args.interval)
    except KeyboardInterrupt:
        print("\nArrêt du simulateur.")
        return 0


def main() -> int:
    parser = argparse.ArgumentParser(description="Simulateur de capteur DHT11 Cold Chain (MQTT/HTTP, stdlib)")
    parser.add_argument(
        "--transport",
        choices=("mqtt", "http"),
        default="mqtt",
        help="Protocole d'envoi (défaut: mqtt)",
    )
    parser.add_argument("--broker", default=DEFAULT_BROKER, help=f"Hôte broker MQTT RabbitMQ (défaut: {DEFAULT_BROKER})")
    parser.add_argument("--port", type=int, default=DEFAULT_PORT, help=f"Port MQTT (défaut: {DEFAULT_PORT})")
    parser.add_argument("--topic", default=DEFAULT_TOPIC, help=f"Topic MQTT (défaut: {DEFAULT_TOPIC})")
    parser.add_argument("--username", default=DEFAULT_USER, help="Nom d'utilisateur MQTT optionnel")
    parser.add_argument("--password", default=DEFAULT_PASS, help="Mot de passe MQTT optionnel")
    parser.add_argument("--url", default=DEFAULT_URL, help=f"URL HTTP de secours (défaut: {DEFAULT_URL})")
    parser.add_argument("--temp", type=float, help="Température unique à envoyer (°C)")
    parser.add_argument("--null", action="store_true", help="Envoyer temp=null (vérifie la non-régression)")
    parser.add_argument("--hum", type=float, default=50.0, help="Humidité relative %% (défaut: 50.0)")
    parser.add_argument("--sequence", action="store_true", help="Exécuter la séquence complète de la page 9 du TP")
    parser.add_argument("--delay", type=float, default=1.0, help="Pause en secondes entre les mesures de --sequence")
    parser.add_argument("--loop", action="store_true", help="Boucler en continu (défaut: 1200s = 20 min)")
    parser.add_argument("--interval", type=float, default=DEFAULT_INTERVAL, help="Intervalle en secondes pour --loop")
    parser.add_argument("--min-temp", type=float, default=2.5, help="Température min simulée en mode --loop")
    parser.add_argument("--max-temp", type=float, default=7.5, help="Température max simulée en mode --loop")
    parser.add_argument("--esp-format", action="store_true", help="Utiliser le payload JSON ESP8266")
    args = parser.parse_args()

    if args.sequence:
        return run_sequence(args)
    if args.loop:
        return run_loop(args)
    if args.null:
        return send_reading(args, None, args.hum)
    if args.temp is not None:
        return send_reading(args, args.temp, args.hum)

    parser.print_help()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
