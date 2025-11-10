#!/bin/bash

echo "📊 Estado de Training.IA Server + Tailscale"
echo "==========================================="

cd "$(dirname "$0")/.."

# Estado de Tailscale
echo "🔗 Tailscale:"
if command -v tailscale &> /dev/null; then
    TAILSCALE_IP=$(tailscale ip -4 2>/dev/null)
    if [ -n "$TAILSCALE_IP" ]; then
        echo "   ✅ Conectado - IP: $TAILSCALE_IP"
        echo "   📊 Estado:"
        tailscale status | head -5 | sed 's/^/      /'
    else
        echo "   ❌ No conectado"
    fi
else
    echo "   ❌ No instalado"
fi

echo ""

# Estado del servidor
echo "🖥️ Servidor:"

# Verificar PM2
if command -v pm2 &> /dev/null && pm2 list | grep -q "training-ai"; then
    echo "   ✅ PM2 - Ejecutándose"
    pm2 show training-ai | grep -E "(status|uptime|cpu|memory)" | sed 's/^/      /'
    
# Verificar PID file
elif [ -f .server.pid ]; then
    PID=$(cat .server.pid)
    if ps -p $PID > /dev/null 2>&1; then
        echo "   ✅ Node.js - Ejecutándose (PID: $PID)"
        ps -p $PID -o pid,ppid,etime,cmd --no-headers | sed 's/^/      /'
    else
        echo "   ❌ PID file existe pero proceso no activo"
        rm .server.pid
    fi
    
# Verificar puerto
elif netstat -tlnp 2>/dev/null | grep -q ":3001 "; then
    echo "   ✅ Puerto 3001 ocupado"
    netstat -tlnp 2>/dev/null | grep ":3001 " | sed 's/^/      /'
else
    echo "   ❌ No ejecutándose"
fi

echo ""

# Estado de Ollama
echo "🤖 Ollama:"
if curl -s http://localhost:11434/api/tags > /dev/null 2>&1; then
    MODELS=$(curl -s http://localhost:11434/api/tags | jq -r '.models | length' 2>/dev/null)
    echo "   ✅ Disponible - $MODELS modelos"
    
    # Mostrar modelos disponibles
    echo "   📚 Modelos:"
    curl -s http://localhost:11434/api/tags | jq -r '.models[].name' 2>/dev/null | sed 's/^/      - /'
else
    echo "   ❌ No disponible"
fi

echo ""

# Health check de la API
echo "🩺 API Health Check:"
if [ -n "$TAILSCALE_IP" ]; then
    if curl -s http://$TAILSCALE_IP:3001/api/health > /dev/null 2>&1; then
        echo "   ✅ API respondiendo via Tailscale"
        curl -s http://$TAILSCALE_IP:3001/api/health | jq -r '
            "      Estado: " + .status,
            "      Ollama: " + (.ollama.available | tostring),
            "      Modelos: " + (.ollama.models | tostring),
            "      Uptime: " + (.server.uptime | tostring) + "s"
        ' 2>/dev/null
    else
        echo "   ❌ API no responde via Tailscale"
    fi
else
    echo "   ⚠️  No se puede probar - Tailscale no disponible"
fi

# Información de conexión para Flutter
echo ""
echo "📱 Información para Flutter:"
if [ -n "$TAILSCALE_IP" ]; then
    echo "   🔗 URL para Flutter: http://$TAILSCALE_IP:3001"
    echo "   📋 Para copiar:"
    echo "      echo 'http://$TAILSCALE_IP:3001' | xclip -selection clipboard"
else
    echo "   ❌ Tailscale no disponible"
fi