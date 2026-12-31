import os
from datetime import datetime, timedelta
from datetime import timezone as dt_timezone
from unittest import mock

from django.contrib.auth import get_user_model
from django.core.management import CommandError, call_command
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework.authtoken.models import Token
from rest_framework.test import APIClient

from .models import AlerteEnvoyee, Configuration, Dht11, Incident, MessageIncident, Operateur
from .mqtt_client import mqtt_topic_to_routing_key, process_mqtt_payload, publish_led_command

User = get_user_model()


class ColdChainTestCase(TestCase):
    def setUp(self):
        self.cfg = Configuration.get_active()
        self.admin = User.objects.create_superuser('admin_t', 'admin@test.local', 'pass123')
        self.tech_user = User.objects.create_user('tech_t', 'tech@test.local', 'pass123', first_name='Yassine')
        self.mgr_user = User.objects.create_user('mgr_t', 'mgr@test.local', 'pass123', first_name='Oussama')
        self.ceo_user = User.objects.create_user('ceo_t', 'ceo@test.local', 'pass123', first_name='Directeur')
        self.no_profile_user = User.objects.create_user('guest_t', 'guest@test.local', 'pass123')

        self.tech = Operateur.objects.create(user=self.tech_user, role=Operateur.Role.TECH, telephone='0601')
        self.mgr = Operateur.objects.create(user=self.mgr_user, role=Operateur.Role.MANAGER, telephone='0602')
        self.ceo = Operateur.objects.create(user=self.ceo_user, role=Operateur.Role.CEO, telephone='0603')

        self.client = APIClient()

    def auth_as(self, user):
        token, _ = Token.objects.get_or_create(user=user)
        self.client.credentials(HTTP_AUTHORIZATION=f'Token {token.key}')

    def post_temp(self, temp, hum=50.0):
        with mock.patch('DHT.services.envoyer_email'), mock.patch('DHT.services.envoyer_telegram'):
            return self.client.post('/api/post', {'temp': temp, 'hum': hum}, format='json')

    def test_pdf_page_9_full_sequence(self):
        """Valide la séquence exacte : 5, 9, 11, 1, 6, 2, 8, 9, null."""
        # 5°C : aucun incident
        r = self.post_temp(5)
        self.assertEqual(r.status_code, 201)
        self.assertEqual(Incident.objects.count(), 0)

        # 9°C : ouverture min=max=9
        r = self.post_temp(9)
        self.assertEqual(r.status_code, 201)
        self.assertEqual(Incident.objects.count(), 1)
        inc1 = Incident.objects.first()
        self.assertTrue(inc1.en_cours)
        self.assertEqual((inc1.temperature_min, inc1.temperature_max), (9.0, 9.0))

        # 11°C : même incident, max=11
        self.post_temp(11)
        self.assertEqual(Incident.objects.count(), 1)
        inc1.refresh_from_db()
        self.assertEqual((inc1.temperature_min, inc1.temperature_max), (9.0, 11.0))

        # 1°C : même incident, min=1
        self.post_temp(1)
        self.assertEqual(Incident.objects.count(), 1)
        inc1.refresh_from_db()
        self.assertEqual((inc1.temperature_min, inc1.temperature_max), (1.0, 11.0))

        # 6°C : clôture sans inclure 6°C dans min/max
        self.post_temp(6)
        inc1.refresh_from_db()
        self.assertFalse(inc1.en_cours)
        self.assertIsNotNone(inc1.fin)
        self.assertIsNotNone(inc1.duree)
        self.assertEqual((inc1.temperature_min, inc1.temperature_max), (1.0, 11.0))

        # 2°C puis 8°C (bornes inclusives) : aucun nouvel incident
        self.post_temp(2)
        self.post_temp(8)
        self.assertEqual(Incident.objects.count(), 1)

        # 9°C : nouvel incident ouvert
        self.post_temp(9)
        self.assertEqual(Incident.objects.count(), 2)
        inc2 = Incident.objects.filter(en_cours=True).first()
        self.assertIsNotNone(inc2)
        self.assertNotEqual(inc1.id, inc2.id)
        self.assertEqual((inc2.temperature_min, inc2.temperature_max), (9.0, 9.0))

        # null : aucun changement d'état
        r_null = self.post_temp(None)
        self.assertEqual(r_null.status_code, 201)
        self.assertEqual(Incident.objects.count(), 2)
        inc2.refresh_from_db()
        self.assertTrue(inc2.en_cours)
        self.assertEqual((inc2.temperature_min, inc2.temperature_max), (9.0, 9.0))

    def test_esp8266_payload_format(self):
        payload = {
            'device_id': 'LAB1-FRIGO01-T1',
            'seq': 12,
            'ts': '2026-12-23T12:40:00Z',
            'temperature_c': 10.5,
            'humidity_pct': 47.0,
            'rssi_dbm': -61,
            'fw': '1.0.0',
        }
        with mock.patch('DHT.services.envoyer_email'), mock.patch('DHT.services.envoyer_telegram'):
            r = self.client.post('/api/v1/mesures', payload, format='json')
        self.assertEqual(r.status_code, 201)
        m = Dht11.objects.first()
        self.assertEqual((m.temp, m.hum), (10.5, 47.0))
        self.assertEqual(Incident.objects.filter(en_cours=True).count(), 1)

    def test_auth_and_mission_3_permissions(self):
        # Unauthenticated sensor POST works
        self.assertEqual(self.post_temp(5.5).status_code, 201)
        # Unauthenticated reads blocked
        self.assertEqual(self.client.get('/api/get').status_code, 401)
        self.assertEqual(self.client.get('/api/dashboard/').status_code, 401)
        self.assertEqual(self.client.get('/api/incidents/').status_code, 401)
        self.assertEqual(self.client.get('/api/admin/users/').status_code, 401)

        # Authenticated user without Operateur profile gets 403 on /api/incidents/
        self.auth_as(self.no_profile_user)
        self.assertEqual(self.client.get('/api/get').status_code, 200)
        self.assertEqual(self.client.get('/api/incidents/').status_code, 403)

        # Non-admin operator gets 403 on /api/admin/*
        self.auth_as(self.tech_user)
        self.assertEqual(self.client.get('/api/incidents/').status_code, 200)
        self.assertEqual(self.client.get('/api/admin/users/').status_code, 403)
        self.assertEqual(self.client.get('/api/admin/config/').status_code, 403)

    def test_independent_acks_and_no_double_ack_mission_2(self):
        self.post_temp(10.0)
        inc = Incident.objects.get()

        # TECH ACK
        self.auth_as(self.tech_user)
        r1 = self.client.post(f'/api/incidents/{inc.id}/ack/', {'message': 'Intervention prévue'}, format='json')
        self.assertEqual(r1.status_code, 200)
        inc.refresh_from_db()
        self.assertTrue(inc.ack1)
        self.assertFalse(inc.ack2)
        self.assertFalse(inc.ack3)
        self.assertTrue(inc.en_cours)
        self.assertIsNone(inc.fin)
        self.assertEqual(inc.message1, 'Intervention prévue')
        self.assertIsNotNone(inc.ack1_at)
        self.assertEqual(inc.ack1_by, 'Yassine')

        # Duplicate TECH ACK refused (403) without overwriting original message
        r_dup = self.client.post(f'/api/incidents/{inc.id}/ack/', {'message': 'Ecrasement'}, format='json')
        self.assertEqual(r_dup.status_code, 403)
        inc.refresh_from_db()
        self.assertEqual(inc.message1, 'Intervention prévue')

        # MANAGER ACK
        self.auth_as(self.mgr_user)
        r2 = self.client.post(f'/api/incidents/{inc.id}/ack/', {'message': 'Suivi manager'}, format='json')
        self.assertEqual(r2.status_code, 200)

        # CEO ACK
        self.auth_as(self.ceo_user)
        r3 = self.client.post(f'/api/incidents/{inc.id}/ack/', {'message': 'Vu direction'}, format='json')
        self.assertEqual(r3.status_code, 200)

        inc.refresh_from_db()
        self.assertTrue(inc.ack1 and inc.ack2 and inc.ack3)
        self.assertEqual(inc.message1, 'Intervention prévue')
        self.assertEqual(inc.message2, 'Suivi manager')
        self.assertEqual(inc.message3, 'Vu direction')
        self.assertTrue(inc.en_cours)
        # Un ACK seul ne crée PAS de message dans la discussion
        self.assertEqual(MessageIncident.objects.filter(incident=inc).count(), 0)

    def test_message_auto_acks_without_overwriting_existing_ack(self):
        self.post_temp(10.0)
        inc = Incident.objects.get()

        # TECH envoie un message -> ACK automatique (ack1 = True)
        self.auth_as(self.tech_user)
        r1 = self.client.post(f'/api/incidents/{inc.id}/messages/', {'contenu': 'Je vérifie le frigo'}, format='json')
        self.assertEqual(r1.status_code, 201)
        self.assertTrue(r1.json()['est_ack'])
        self.assertTrue(r1.json()['incident']['ack1'])
        inc.refresh_from_db()
        self.assertTrue(inc.ack1)
        self.assertEqual(inc.ack1_by, 'Yassine')
        self.assertIsNotNone(inc.ack1_at)
        self.assertEqual(inc.message1, 'Je vérifie le frigo')

        # Second message TECH -> n'écrase pas message1 et est_ack=False
        r2 = self.client.post(f'/api/incidents/{inc.id}/messages/', {'contenu': 'Joint remplacé'}, format='json')
        self.assertEqual(r2.status_code, 201)
        self.assertFalse(r2.json()['est_ack'])
        inc.refresh_from_db()
        self.assertEqual(inc.message1, 'Je vérifie le frigo')

        # MANAGER fait un ACK seul -> aucun message créé
        self.auth_as(self.mgr_user)
        self.assertEqual(
            self.client.post(f'/api/incidents/{inc.id}/ack/', {'message': 'Vu manager'}, format='json').status_code,
            200,
        )
        inc.refresh_from_db()
        mgr_ack_at = inc.ack2_at
        self.assertEqual(MessageIncident.objects.filter(incident=inc).count(), 2)

        # MANAGER envoie ensuite un message -> ack2_at inchangé
        r3 = self.client.post(f'/api/incidents/{inc.id}/messages/', {'contenu': 'Merci Yassine'}, format='json')
        self.assertEqual(r3.status_code, 201)
        self.assertFalse(r3.json()['est_ack'])
        inc.refresh_from_db()
        self.assertEqual(inc.ack2_at, mgr_ack_at)
        self.assertEqual(inc.message2, 'Vu manager')

    def test_escalation_counter_1_4_7(self):
        for expected_count in range(1, 9):
            self.post_temp(10.0)
            inc = Incident.objects.filter(en_cours=True).get()
            self.assertEqual(inc.compteur, expected_count)
            roles = list(
                AlerteEnvoyee.objects.filter(incident=inc, compteur=expected_count)
                .values_list('role', flat=True)
            )
            if expected_count < 4:
                self.assertEqual(set(roles), {'TECH'})
            elif expected_count < 7:
                self.assertEqual(set(roles), {'TECH', 'MANAGER'})
            else:
                self.assertEqual(set(roles), {'TECH', 'MANAGER', 'CEO'})

        # Retour à la normale -> clôture sans nouvelle alerte
        total_alerts = AlerteEnvoyee.objects.count()
        self.post_temp(5.0)
        self.assertEqual(Incident.objects.filter(en_cours=True).count(), 0)
        self.assertEqual(AlerteEnvoyee.objects.count(), total_alerts)

    def test_admin_cannot_access_dashboard_or_measures(self):
        self.auth_as(self.admin)
        self.assertEqual(self.client.get('/api/dashboard/').status_code, 403)
        self.assertEqual(self.client.get('/api/get').status_code, 403)
        self.assertEqual(self.client.get('/api/latest/').status_code, 403)
        self.assertEqual(self.client.get('/api/prediction/').status_code, 403)
        # Admin conserve l'accès à l'administration
        self.assertEqual(self.client.get('/api/admin/users/').status_code, 200)
        self.assertEqual(self.client.get('/api/admin/config/').status_code, 200)

    def test_incident_gravity_10_hours(self):
        now = timezone.now()
        short_inc = Incident.objects.create(
            debut=now - timedelta(hours=9, minutes=59),
            fin=now,
            en_cours=False,
            duree=timedelta(hours=9, minutes=59),
            temperature_min=9.0,
            temperature_max=10.0,
        )
        long_inc = Incident.objects.create(
            debut=now - timedelta(hours=10, minutes=1),
            fin=now,
            en_cours=False,
            duree=timedelta(hours=10, minutes=1),
            temperature_min=9.0,
            temperature_max=12.0,
        )
        self.auth_as(self.tech_user)
        r_short = self.client.get(f'/api/incidents/{short_inc.id}/').json()
        r_long = self.client.get(f'/api/incidents/{long_inc.id}/').json()
        self.assertFalse(r_short['est_grave'])
        self.assertTrue(r_long['est_grave'])

    def test_messages_and_manual_close_forbidden(self):
        self.post_temp(12.0)
        inc = Incident.objects.get()
        self.auth_as(self.tech_user)
        r_msg = self.client.post(f'/api/incidents/{inc.id}/messages/', {'contenu': 'Porte ouverte'}, format='json')
        self.assertEqual(r_msg.status_code, 201)

        r_close = self.client.post(f'/api/incidents/{inc.id}/close/', {'note': 'Tentative manuelle'}, format='json')
        self.assertEqual(r_close.status_code, 403)
        inc.refresh_from_db()
        self.assertTrue(inc.en_cours)
        self.assertIsNone(inc.fin)
        self.assertFalse(inc.cloture_manuelle)

        # Le retour de la température dans la plage autorisée clôture automatiquement l'incident
        self.post_temp(5.0)
        inc.refresh_from_db()
        self.assertFalse(inc.en_cours)
        self.assertIsNotNone(inc.fin)
        self.assertFalse(inc.cloture_manuelle)

    def test_admin_and_closed_incident_cannot_send_messages(self):
        self.post_temp(11.0)
        inc = Incident.objects.get()

        # L'administrateur ne peut pas envoyer de message
        self.auth_as(self.admin)
        r_admin = self.client.post(
            f'/api/incidents/{inc.id}/messages/',
            {'contenu': 'Message admin interdit'},
            format='json',
        )
        self.assertEqual(r_admin.status_code, 403)
        self.assertEqual(MessageIncident.objects.filter(incident=inc).count(), 0)

        # Un opérateur peut écrire tant que l'incident est en cours
        self.auth_as(self.tech_user)
        r_open = self.client.post(
            f'/api/incidents/{inc.id}/messages/',
            {'contenu': 'Vérification du compresseur'},
            format='json',
        )
        self.assertEqual(r_open.status_code, 201)
        self.assertEqual(MessageIncident.objects.filter(incident=inc).count(), 1)

        # Retour dans la plage normale -> clôture automatique
        self.post_temp(5.0)
        inc.refresh_from_db()
        self.assertFalse(inc.en_cours)

        # Personne ne peut envoyer de message sur un incident déjà clôturé
        for user in (self.tech_user, self.mgr_user):
            self.auth_as(user)
            r_closed = self.client.post(
                f'/api/incidents/{inc.id}/messages/',
                {'contenu': 'Message après clôture'},
                format='json',
            )
            self.assertEqual(r_closed.status_code, 403)
        self.assertEqual(MessageIncident.objects.filter(incident=inc).count(), 1)

    def test_admin_users_and_config_affect_detection(self):
        self.auth_as(self.admin)
        # Update thresholds to 10..20
        r_cfg = self.client.put(
            '/api/admin/config/',
            {'seuil_min': 10.0, 'seuil_max': 20.0, 'intervalle_mesure_min': 20},
            format='json',
        )
        self.assertEqual(r_cfg.status_code, 200)

        # 15°C should not open an incident under 10..20
        self.post_temp(15.0)
        self.assertEqual(Incident.objects.count(), 0)

        # Duplicate role refused with 400
        r_dup_role = self.client.post(
            '/api/admin/users/',
            {'username': 'tech2', 'password': 'password123', 'role': 'TECH'},
            format='json',
        )
        self.assertEqual(r_dup_role.status_code, 400)

        # Create & delete normal user
        r_new = self.client.post(
            '/api/admin/users/',
            {'username': 'observer1', 'password': 'password123', 'first_name': 'Obs'},
            format='json',
        )
        self.assertEqual(r_new.status_code, 201)
        new_id = r_new.json()['id']
        self.assertEqual(self.client.delete(f'/api/admin/users/{new_id}/').status_code, 204)

    def test_dashboard_and_ai_prediction(self):
        now = timezone.now()
        for i, temp in enumerate([4.0, 4.8, 5.6, 6.5, 7.2, 7.9]):
            m = Dht11.objects.create(temp=temp, hum=50.0)
            Dht11.objects.filter(pk=m.pk).update(dt=now - timedelta(minutes=(5 - i) * 20))

        self.auth_as(self.tech_user)
        r = self.client.get('/api/dashboard/?period=24h')
        self.assertEqual(r.status_code, 200)
        data = r.json()
        self.assertIn('stats', data)
        self.assertIn('prediction', data)
        pred = data['prediction']
        self.assertTrue(pred['disponible'])
        self.assertEqual(len(pred['predictions']), 6)
        self.assertEqual(pred['tendance'], 'hausse')
        self.assertTrue(pred['risque_incident'])
        self.assertIsNotNone(pred['temps_avant_alerte_min'])

    def _mesure_le(self, dt, temp=5.0, hum=50.0):
        m = Dht11.objects.create(temp=temp, hum=hum)
        Dht11.objects.filter(pk=m.pk).update(dt=dt)
        return m.pk

    def test_dashboard_date_range(self):
        debut = datetime(2026, 12, 10, tzinfo=dt_timezone.utc)
        fin = datetime(2026, 12, 12, tzinfo=dt_timezone.utc)
        self._mesure_le(debut - timedelta(seconds=1), temp=20.0)
        dans_1 = self._mesure_le(debut, temp=3.0)
        dans_2 = self._mesure_le(fin - timedelta(seconds=1), temp=5.0)
        self._mesure_le(fin, temp=30.0)
        self.auth_as(self.tech_user)

        def lire(**params):
            return self.client.get('/api/dashboard/', params)

        # Début inclus, fin exclue ; les statistiques suivent la plage.
        data = lire(date_from='2026-12-10T00:00:00Z', date_to='2026-12-12T00:00:00Z').json()
        self.assertEqual(data['period'], 'custom')
        self.assertEqual([m['id'] for m in data['series']], [dans_1, dans_2])
        self.assertEqual((data['stats']['temp_min'], data['stats']['temp_max']), (3.0, 5.0))
        self.assertEqual(data['stats']['count'], 2)

        # Une seule borne suffit.
        self.assertEqual(len(lire(date_from='2026-12-10T00:00:00Z').json()['series']), 3)
        self.assertEqual(len(lire(date_to='2026-12-12T00:00:00Z').json()['series']), 3)

        # Plage vide : aucune donnée d'une autre période n'est renvoyée à la place.
        vide = lire(date_from='2025-01-01T00:00:00Z', date_to='2025-01-02T00:00:00Z').json()
        self.assertEqual(vide['series'], [])
        self.assertEqual(vide['stats']['count'], 0)
        self.assertIsNone(vide['stats']['temp_min'])
        self.assertFalse(vide['used_fallback'])

        # Dates invalides ou inversées.
        for params in (
            {'date_from': 'demain'},
            {'date_from': '2026-13-45T00:00:00Z'},
            {'date_from': '2026-12-12T00:00:00Z', 'date_to': '2026-12-10T00:00:00Z'},
        ):
            self.assertEqual(lire(**params).status_code, 400, params)

    def test_dashboard_long_range_is_complete_and_keeps_peaks(self):
        debut = datetime(2026, 11, 1, tzinfo=dt_timezone.utc)
        Dht11.objects.bulk_create([Dht11(temp=5.0, hum=50.0) for _ in range(2000)])
        mesures = list(Dht11.objects.order_by('id'))
        for i, m in enumerate(mesures):
            m.dt = debut + timedelta(minutes=20 * i)
        mesures[777].temp = 14.0
        mesures[1234].hum = 91.0
        Dht11.objects.bulk_update(mesures, ['dt', 'temp', 'hum'])

        self.auth_as(self.tech_user)
        r = self.client.get('/api/dashboard/', {'date_from': '2026-11-01T00:00:00Z'})
        ids = [m['id'] for m in r.json()['series']]
        self.assertLessEqual(len(ids), 302)
        self.assertEqual((ids[0], ids[-1]), (mesures[0].pk, mesures[-1].pk))
        self.assertIn(mesures[777].pk, ids)
        self.assertIn(mesures[1234].pk, ids)
        self.assertEqual(ids, sorted(ids))
        self.assertEqual(r.json()['stats']['count'], 2000)

    def test_mqtt_payload_opens_closes_and_handles_null(self):
        with mock.patch('DHT.services.envoyer_email'), mock.patch('DHT.services.envoyer_telegram'):
            m1 = process_mqtt_payload(b'{"temp": 9.5, "hum": 50}')
        self.assertIsNotNone(m1)
        self.assertEqual(Incident.objects.filter(en_cours=True).count(), 1)
        inc = Incident.objects.get()
        self.assertEqual((inc.temperature_min, inc.temperature_max), (9.5, 9.5))

        # Format ESP8266 normal : clôture sans altérer min/max
        with mock.patch('DHT.services.envoyer_email'), mock.patch('DHT.services.envoyer_telegram'):
            m2 = process_mqtt_payload(
                b'{"device_id": "LAB1-FRIGO01-T1", "temperature_c": 5.5, "humidity_pct": 48.0}'
            )
        self.assertIsNotNone(m2)
        inc.refresh_from_db()
        self.assertFalse(inc.en_cours)
        self.assertEqual((inc.temperature_min, inc.temperature_max), (9.5, 9.5))

        # temp=null : enregistré sans changer l'état
        m3 = process_mqtt_payload(b'{"temp": null, "hum": 50}')
        self.assertIsNotNone(m3)
        self.assertIsNone(m3.temp)
        self.assertEqual(Incident.objects.count(), 1)

        # JSON invalide : ignoré proprement
        self.assertIsNone(process_mqtt_payload(b'{not valid json'))
        self.assertEqual(Dht11.objects.count(), 3)

    def test_mqtt_led_command_and_api_auth(self):
        self.assertEqual(mqtt_topic_to_routing_key('iot/dht11/data'), 'iot.dht11.data')
        self.assertEqual(mqtt_topic_to_routing_key('/iot/esp8266/led/'), 'iot.esp8266.led')

        mock_conn = mock.MagicMock()
        mock_conn.is_open = True
        mock_channel = mock.MagicMock()
        mock_conn.channel.return_value = mock_channel

        with mock.patch('DHT.mqtt_client.pika.BlockingConnection', return_value=mock_conn):
            cmd = publish_led_command('on')
        self.assertEqual(cmd, 'ON')
        mock_channel.basic_publish.assert_called_once()
        publish_kwargs = mock_channel.basic_publish.call_args.kwargs
        self.assertEqual(publish_kwargs['exchange'], 'amq.topic')
        self.assertEqual(publish_kwargs['routing_key'], 'iot.esp8266.led')
        self.assertEqual(publish_kwargs['body'], b'ON')
        mock_conn.close.assert_called_once()

        with self.assertRaises(ValueError):
            publish_led_command('blink')

        # Sans authentification : refusé (401)
        self.assertEqual(self.client.post('/api/led/on').status_code, 401)

        # Avec authentification : publie via RabbitMQ
        self.auth_as(self.tech_user)
        with mock.patch('DHT.api.publish_led_command', return_value='ON') as pub_mock:
            r = self.client.post('/api/led/on')
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json(), {'status': 'ok', 'led': 'ON'})
        pub_mock.assert_called_once_with('on')


class MiseEnLigneTestCase(TestCase):
    """Réglages plus stricts utilisés quand l'application est en ligne."""

    @override_settings(MESURES_HTTP_PUBLIQUES=False)
    def test_mesure_http_refusee_sans_compte(self):
        client = APIClient()
        for url in ('/api/post', '/api/v1/mesures'):
            r = client.post(url, {'temp': 5, 'hum': 50}, format='json')
            self.assertEqual(r.status_code, 401)
        self.assertEqual(Dht11.objects.count(), 0)

        user = User.objects.create_user('op_t', password='pass123')
        client.credentials(HTTP_AUTHORIZATION=f'Token {Token.objects.create(user=user).key}')
        r = client.post('/api/post', {'temp': 5, 'hum': 50}, format='json')
        self.assertEqual(r.status_code, 201)

    def test_mots_de_passe_de_demo_interdits_en_ligne(self):
        noms = ('ADMIN', 'TECH', 'MANAGER', 'CEO')
        vides = {f'COLDCHAIN_MDP_{n}': '' for n in noms}
        with mock.patch.dict(os.environ, vides), override_settings(DEBUG=False):
            with self.assertRaises(CommandError):
                call_command('init_coldchain', verbosity=0, stdout=mock.Mock())

        choisis = {f'COLDCHAIN_MDP_{n}': f'choisi-{n}' for n in noms}
        with mock.patch.dict(os.environ, choisis), override_settings(DEBUG=False):
            call_command('init_coldchain', stdout=mock.Mock())
        admin = User.objects.get(username='admin')
        self.assertTrue(admin.check_password('choisi-ADMIN'))
        self.assertFalse(admin.check_password('admin123'))
