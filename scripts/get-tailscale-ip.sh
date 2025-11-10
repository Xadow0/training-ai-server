#!/bin/bash

echo "🔍 Obteniendo información de Tailscale..."

# Verificar que Tailscale esté instalado
if ! command -v tailscale &> /dev/null; then
    echo "❌ Tailscale no está instalado"
    exit 1
fi

# Obtener IP
TAILSCALE_IP=$(tailscale ip -4 2>/dev/null)

if [ -n "$TAILSCALE_IP" ]; then
    echo "✅ IP de Tailscale: $TAILSCALE_IP"
    echo "🔗 URL completa: http://$TAILSCALE_IP:3001"
    echo ""
    echo "📋 Comandos útiles:"
    echo "   # Copiar URL al portapapeles"
    echo "   echo 'http://$TAILSCALE_IP:3001' | xclip -selection clipboard"
    echo ""
    echo "   # Test de conexión"
    echo "   curl http://$TAILSCALE_IP:3001/api/health"
    echo ""
    echo "   # Para usar en Flutter:"
    echo "   static const String baseUrl = 'http://$TAILSCALE_IP:3001';"
    
    # Guardar en archivo para otros scripts
    echo "$TAILSCALE_IP" > .tailscale-ip
    
    # Intentar copiar al portapapeles si xclip está disponible
    if command -v xclip &> /dev/null; then
        echo "http://$TAILSCALE_IP:3001" | xclip -selection clipboard
        echo ""
        echo "📎 URL copiada al portapapeles!"
    fi
    
else
    echo "❌ No se pudo obtener IP de Tailscale"
    echo "   ¿Está Tailscale conectado?"
    echo "   Ejecuta: sudo tailscale up"
    exit 1
fi