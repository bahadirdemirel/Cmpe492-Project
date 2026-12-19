"""Create the default admin account (username "admin", password "admin") for the admin panel.

Meant for local use: anyone running the project on a public server should change this password
(Django admin or `python manage.py changepassword admin`). An existing "admin" user is left untouched,
so a changed password is never reset.
"""
from django.contrib.auth.hashers import make_password
from django.db import migrations


def create_admin(apps, schema_editor):
    User = apps.get_model('users', 'User')
    if not User.objects.filter(username='admin').exists():
        User.objects.create(username='admin', password=make_password('admin'), is_staff=True, is_superuser=True)


class Migration(migrations.Migration):
    dependencies = [('users', '0002_walletchallenge')]
    operations = [migrations.RunPython(create_admin, migrations.RunPython.noop)]
