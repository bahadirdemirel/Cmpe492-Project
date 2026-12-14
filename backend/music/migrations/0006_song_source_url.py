from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [('music', '0005_alter_song_file_song_unique_local_audio_file')]
    operations = [migrations.AddField(model_name='song', name='source_url', field=models.URLField(blank=True, max_length=2048))]
