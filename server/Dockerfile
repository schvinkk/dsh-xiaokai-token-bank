FROM python:3.11-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY app ./app
# 运行时密钥用 --env-file 或 -e 注入；绝不能把示例配置当成 .env 打进镜像
EXPOSE 8000
CMD ["python", "app/main.py"]