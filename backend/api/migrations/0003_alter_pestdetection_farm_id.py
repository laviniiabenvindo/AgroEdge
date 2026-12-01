from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('api', '0002_pestdetection_user'),
    ]

    operations = [
        migrations.AlterField(
            model_name='pestdetection',
            name='farm_id',
            field=models.CharField(db_index=True, max_length=150),
        ),
    ]
