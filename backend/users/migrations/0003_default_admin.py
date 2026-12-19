"""Create a staff viewer only in the explicitly configured local demo.

Normal deployments create their own administrator; migrations never install a known production password.
An existing username is left untouched, including its password and privileges.
"""
from django.conf import settings
from django.contrib.auth.hashers import make_password
from django.db import migrations


def create_admin(apps, schema_editor):
    if not (settings.DEBUG and settings.CHAIN_ID == 31337 and settings.DEMO_BOTS_FLAG):
        return
    User = apps.get_model('users', 'User')
    users = User.objects.using(schema_editor.connection.alias)
    if not users.filter(username='admin').exists():
        users.create(username='admin', password=make_password('admin'), is_staff=True, is_superuser=False)


class Migration(migrations.Migration):
    dependencies = [('users', '0002_walletchallenge')]
    operations = [migrations.RunPython(create_admin, migrations.RunPython.noop)]
