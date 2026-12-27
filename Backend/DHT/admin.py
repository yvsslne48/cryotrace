from django.contrib import admin

from .models import AlerteEnvoyee, Configuration, Dht11, Incident, MessageIncident, Operateur

admin.site.register([Dht11, Incident, Operateur, MessageIncident, AlerteEnvoyee, Configuration])
