from django.contrib import admin

from .models import Configuration, Dht11, Incident, MessageIncident, Operateur

admin.site.register([Dht11, Incident, Operateur, MessageIncident, Configuration])
