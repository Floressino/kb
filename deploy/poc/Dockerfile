FROM python:3.12-slim
WORKDIR /srv/kb
COPY kb/requirements.txt ./requirements.txt
RUN pip install --no-cache-dir -r requirements.txt gunicorn==23.0.0
COPY kb/app ./app
COPY kb/static ./static
COPY kb/deploy/poc ./deploy/poc
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
USER 10001:10001
CMD ["gunicorn", "--bind", "0.0.0.0:8000", "--workers", "2", "--timeout", "300", "--access-logfile", "-", "--error-logfile", "-", "app.wsgi:application"]
