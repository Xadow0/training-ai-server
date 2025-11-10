#!/bin/bash

echo "🛑 Deteniendo Training.IA Server..."

cd "$(dirname "$0")/.."

# Intentar detener con PM2
if command -v pm2 &> /dev/null && pm2 list | grep -q "training-ai"; then
    echo "🔄 Deteniendo con PM2..."
    pm2 stop training-ai
    pm2 delete training-ai
    echo "✅ Servidor detenido (PM2)"
    
# Intentar detener con PID file
elif [ -f .server.pid ]; then
    echo "🔄 Deteniendo proceso..."
    PID=$(cat .server.pid)
    if ps -p $PID > /dev/null 2>&1; then
        kill $PID
        sleep 2
        if ps -p $PID > /dev/null 2>&1; then
            kill -9 $PID
        fi
        rm .server.pid
        echo "✅ Servidor detenido (PID $PID)"
    else
        echo "⚠️  Proceso no encontrado, limpiando PID file"
        rm .server.pid
    fi
    
# Buscar y matar procesos por puerto
else
    echo "🔍 Buscando procesos en puerto 3001..."
    PID=$(lsof -ti:3001 2>/dev/null)
    if [ -n "$PID" ]; then
        kill $PID
        echo "✅ Proceso en puerto 3001 detenido"
    else
        echo "ℹ️  No se encontraron procesos ejecutándose"
    fi
fi

# Limpiar archivos temporales
rm -f .tailscale-ip

echo "🛑 Training.IA Server detenido"