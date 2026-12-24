from django.http import JsonResponse


def health(request):
    return JsonResponse({
        'service': 'Cold Chain IoT API',
        'status': 'ok',
        'endpoints': {
            'sensor_post': '/api/post',
            'sensor_esp8266': '/api/v1/mesures',
            'login': '/api/auth/login/',
            'dashboard': '/api/dashboard/',
            'incidents': '/api/incidents/',
            'admin_users': '/api/admin/users/',
            'admin_config': '/api/admin/config/',
        },
    })
