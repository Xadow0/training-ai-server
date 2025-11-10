#!/bin/bash

echo "🔗 Iniciando Training.IA Server con Tailscale"
echo "=============================================="

# Ir al directorio del proyecto
cd "$(dirname "$0")/.."

# Verificar que Tailscale esté funcionando
echo "🔍 Verificando Tailscale..."
if ! command -v tailscale &> /dev/null; then
    echo "❌ Tailscale no está instalado"
    echo "   Instala desde: https://tailscale.com/download/linux"
    exit 1
fi

# Verificar estado de Tailscale
if ! tailscale status &> /dev/null; then
    echo "❌ Tailscale no está conectado"
    echo "   Ejecuta: sudo tailscale up"
    exit 1
fi

# Obtener IP de Tailscale
TAILSCALE_IP=$(tailscale ip -4 2>/dev/null)
if [ -z "$TAILSCALE_IP" ]; then
    echo "❌ No se pudo obtener IP de Tailscale"
    exit 1
fi

echo "✅ Tailscale funcionando - IP: $TAILSCALE_IP"

# Verificar que Ollama esté ejecutándose
echo "🤖 Verificando Ollama..."
if ! curl -s http://localhost:11434/api/tags > /dev/null 2>&1; then
    echo "⚠️  Ollama no está ejecutándose. Intentando iniciar..."
    if command -v ollama &> /dev/null; then
        ollama serve &
        sleep 3
        echo "✅ Ollama iniciado"
    else
        echo "❌ Ollama no está instalado"
        echo "   Instala desde: https://ollama.ai"
        exit 1
    fi
else
    echo "✅ Ollama funcionando"
fi

# Verificar modelos disponibles
MODELS=$(curl -s http://localhost:11434/api/tags | jq -r '.models | length' 2>/dev/null)
if [ "$MODELS" = "null" ] || [ "$MODELS" = "0" ]; then
    echo "⚠️  No hay modelos descargados en Ollama"
    echo "   Descarga algunos modelos:"
    echo "   ollama pull phi3"
    echo "   ollama pull mistral"
else
    echo "✅ $MODELS modelos disponibles en Ollama"
fi

# Verificar dependencias de Node.js
if [ ! -d "node_modules" ]; then
    echo "📦 Instalando dependencias de Node.js..."
    npm install
fi

# Crear archivo .env si no existe
if [ ! -f .env ]; then
    echo "📋 Creando archivo .env..."
    cp .env.example .env
fi

# Crear directorio de logs
mkdir -p logs

# Iniciar servidor
echo "🚀 Iniciando servidor..."
echo ""

# Usar PM2 si está disponible, sino node directo
if command -v pm2 &> /dev/null; then
    echo "🔄 Usando PM2..."
    pm2 start server.js --name "training-ai" --log logs/combined.log
    pm2 save
    
    # Mostrar información
    echo ""
    echo "🎉 Training.IA Server iniciado con PM2"
    echo "======================================="
    echo "🌐 URL Local:     http://localhost:3001"
    echo "🔗 URL Tailscale: http://$TAILSCALE_IP:3001"
    echo ""
    echo "📊 Comandos útiles:"
    echo "   pm2 status"
    echo "   pm2 logs training-ai"
    echo "   pm2 stop training-ai"
    echo "   pm2 restart training-ai"
    echo ""
    echo "🧪 Test rápido:"
    echo "   curl http://$TAILSCALE_IP:3001/api/health"
    
else
    echo "🔄 Iniciando con Node.js..."
    node server.js &
    SERVER_PID=$!
    echo $SERVER_PID > .server.pid
    
    # Esperar a que el servidor inicie
    sleep 3
    
    # Verificar que el servidor esté funcionando
    if curl -s http://localhost:3001/api/health > /dev/null 2>&1; then
        echo ""
        echo "🎉 Training.IA Server iniciado"
        echo "==============================="
        echo "🌐 URL Local:     http://localhost:3001"
        echo "🔗 URL Tailscale: http://$TAILSCALE_IP:3001"
        echo "📊 PID:           $SERVER_PID"
        echo ""
        echo "🧪 Test rápido:"
        echo "   curl http://$TAILSCALE_IP:3001/api/health"
        echo ""
        echo "🛑 Para parar:"
        echo "   ./scripts/stop-tailscale.sh"
        
        # Guardar información para otros scripts
        echo "$TAILSCALE_IP" > .tailscale-ip
        
    else
        echo "❌ Error: El servidor no responde"
        kill $SERVER_PID 2>/dev/null
        exit 1
    fi
fi