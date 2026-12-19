from django.urls import include, path

from . import admin_panel, views

urlpatterns = [
    path('health/', views.health, name='health'),
    path('admin-panel/stats/', admin_panel.AdminStatsView.as_view(), name='admin-stats'),
    path('admin-panel/demo-users/', admin_panel.DemoUsersView.as_view(), name='admin-demo-users'),
    path('auth/', include('users.urls')),
    path('', include('music.urls')),
]
