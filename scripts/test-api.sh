#!/bin/bash

# Script de pruebas para Training.IA API con Tailscale

cd "$(dirname "$0")/.."

# Obtener IP de Tailscale
if [ -f .tailscale-ip ]; then
    TAILSCALE_IP=$(cat .tailscale-ip)
else
    TAILSCALE_IP=$(tailscale ip -4 2>/dev/null)
fi

if [ -z "$TAILSCALE_IP" ]; then
    echo "❌ No se pudo obtener IP de Tailscale"
    exit 1
fi

BASE_URL="http://$TAILSCALE_IP:3001"
API_KEY="" # Añadir aquí tu API key si la tienes configurada

echo "🧪 Probando Training.IA API Server via Tailscale"
echo "================================================="
echo "🔗 URL Base: $BASE_URL"
echo ""

# Función para hacer peticiones
make_request() {
    local method=$1
    local endpoint=$2
    local data=$3
    
    if [ -n "$API_KEY" ]; then
        local auth_header="-H \"X-API-Key: $API_KEY\""
    else
        local auth_header=""
    fi
    
    if [ "$method" = "POST" ]; then
        eval curl -s -X POST $auth_header -H \"Content-Type: application/json\" -d \'$data\' \"$BASE_URL$endpoint\"
    else
        eval curl -s $auth_header \"$BASE_URL$endpoint\"
    fi
}

# Test 1: Health Check
echo "1️⃣ Health Check..."
response=$(make_request GET "/api/health")
echo "$response" | jq . 2>/dev/null || echo "$response"
echo ""

# Test 2: Información de Tailscale
echo "2️⃣ Información de Tailscale..."
response=$(make_request GET "/api/tailscale")
echo "$response" | jq . 2>/dev/null || echo "$response"
echo ""

# Test 3: Listar modelos
echo "3️⃣ Listando modelos disponibles..."
response=$(make_request GET "/api/models")
echo "$response" | jq . 2>/dev/null || echo "$response"
echo ""

# Extraer primer modelo para pruebas
first_model=$(echo "$response" | jq -r '.models[0].name' 2>/dev/null)
if [ "$first_model" = "null" ] || [ -z "$first_model" ]; then
    echo "❌ No se encontraron modelos. Asegúrate de tener modelos descargados en Ollama."
    echo "   Ejecuta: ollama pull phi3"
    exit 1
fi

echo "📝 Usando modelo: $first_model"
echo ""

# Test 4: Generación simple
echo "4️⃣ Probando generación sin streaming..."
data='{
  "model": "'$first_model'",
  "prompt": "Responde en una sola palabra: ¿Cuál es la capital de España?",
  "stream": false
}'
response=$(make_request POST "/api/generate" "$data")
echo "$response" | jq . 2>/dev/null || echo "$response"
echo ""

# Test 5: Chat
echo "5️⃣ Probando chat sin streaming..."
data='{
  "model": "'$first_model'",
  "messages": [
    {
      "role": "system",
      "content": "Eres un asistente que responde muy brevemente."
    },
    {
      "role": "user", 
      "content": "Di hola en español"
    }
  ],
  "stream": false
}'
response=$(make_request POST "/api/chat" "$data")
echo "$response" | jq . 2>/dev/null || echo "$response"
echo ""

echo "✅ Pruebas completadas!"
echo ""
echo "📱 Para Flutter, usa esta URL:"
echo "   $BASE_URL"