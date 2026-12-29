FROM python:3.11-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY app ./app
# Runtime secrets/configuration must be injected with --env-file or -e;
# never bake the example configuration into the image as .env.
EXPOSE 8000
CMD ["python", "app/main.py"]
