from django.contrib import admin
from django.urls import include, path

from DHT import api

urlpatterns = [
    path('admin/', admin.site.urls),
    path('', include('DHT.urls')),

    # Capteur DHT11 / ESP8266 (sans authentification pour le capteur local)
    path('api/post', api.Dhtviews.as_view(), name='api_post'),
    path('api/v1/mesures', api.Dhtviews.as_view(), name='api_v1_mesures'),

    # Authentification Token
    path('api/auth/login/', api.auth_login, name='auth_login'),
    path('api/auth/logout/', api.auth_logout, name='auth_logout'),
    path('api/auth/me/', api.auth_me, name='auth_me'),

    # Télémétrie & Tableau de bord
    path('api/', api.Dlist, name='api_list_root'),
    path('api/get', api.Dlist, name='api_get'),
    path('api/latest/', api.latest_reading, name='api_latest'),
    path('api/dashboard/', api.dashboard_summary, name='api_dashboard'),
    path('api/prediction/', api.prediction_view, name='api_prediction'),

    # Incidents, ACK, Discussion et Clôture
    path('api/incidents/', api.incidents_list, name='incidents_list'),
    path('api/incidents/<int:pk>/', api.incident_detail, name='incident_detail'),
    path('api/incidents/<int:pk>/ack/', api.incident_ack, name='incident_ack'),
    path('api/incidents/<int:pk>/messages/', api.incident_messages, name='incident_messages'),
    path('api/incidents/<int:pk>/close/', api.incident_close, name='incident_close'),

    # Administration (staff uniquement)
    path('api/admin/users/', api.admin_users, name='admin_users'),
    path('api/admin/users/<int:pk>/', api.admin_user_delete, name='admin_user_delete'),
    path('api/admin/config/', api.admin_config, name='admin_config'),

    # Commande LED ESP8266 via MQTT
    path('api/led/<str:state>', api.led_control, name='led_control'),
]
