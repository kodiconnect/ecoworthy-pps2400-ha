FROM python:3.13-slim
RUN pip install --no-cache-dir landbook-api==0.10.1 paho-mqtt==2.2.0 cryptography==50.0.2 pycryptodome==4.5.0
WORKDIR /app
COPY ps2400_ha_bridge.py /app/
ENV PYTHONUNBUFFERED=1 \
    PS2400_CREDS=/config/creds.json \
    PS2400_KEY_CACHE=/config/device_cache.json \
    PS2400_LOG=/logs/ps2400-bridge.log
USER 1000:1000
CMD ["python", "/app/ps2400_ha_bridge.py"]
