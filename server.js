const express = require('express');
const cors = require('cors');
const axios = require('axios');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const dotenv = require('dotenv');
const { execSync } = require('child_process');

// Cargar variables de entorno
dotenv.config();

const app = express();
const PORT = process.env.PORT || 3001;
const OLLAMA_BASE_URL = process.env.OLLAMA_BASE_URL || 'http://localhost:11434';

// Función para obtener IP de Tailscale
function getTailscaleIP() {
    try {
        const output = execSync('tailscale ip -4', { encoding: 'utf8' });
        return output.trim();
    } catch (error) {
        console.warn('⚠️  No se pudo obtener IP de Tailscale:', error.message);
        return null;
    }
}

// Obtener información de red
const tailscaleIP = getTailscaleIP();
const networkInfo = {
    local: `http://localhost:${PORT}`,
    tailscale: tailscaleIP ? `http://${tailscaleIP}:${PORT}` : null,
    timestamp: new Date().toISOString()
};

console.log('🌐 Información de red:');
console.log(`   Local: ${networkInfo.local}`);
if (networkInfo.tailscale) {
    console.log(`   Tailscale: ${networkInfo.tailscale}`);
} else {
    console.log('   Tailscale: No disponible');
}

// Middleware de seguridad
app.use(helmet({
    crossOriginEmbedderPolicy: false,
    contentSecurityPolicy: {
        directives: {
            defaultSrc: ["'self'"],
            scriptSrc: ["'self'", "'unsafe-inline'"],
            styleSrc: ["'self'", "'unsafe-inline'"],
            imgSrc: ["'self'", "data:", "https:"],
        },
    },
}));

// Configuración CORS específica para Tailscale
const allowedOrigins = [
    'http://localhost:3000',
    'http://127.0.0.1:3000',
    // Permitir cualquier IP de Tailscale (100.x.x.x)
    /^http:\/\/100\.\d{1,3}\.\d{1,3}\.\d{1,3}(:\d+)?$/,
    // Permitir localhost y IPs locales
    /^http:\/\/192\.168\.\d{1,3}\.\d{1,3}(:\d+)?$/,
    /^http:\/\/10\.\d{1,3}\.\d{1,3}\.\d{1,3}(:\d+)?$/,
];

// Agregar orígenes personalizados del .env
if (process.env.ALLOWED_ORIGINS) {
    allowedOrigins.push(...process.env.ALLOWED_ORIGINS.split(','));
}

app.use(cors({
    origin: function (origin, callback) {
        // Permitir requests sin origin (como aplicaciones móviles)
        if (!origin) return callback(null, true);
        
        // Verificar orígenes permitidos
        const isAllowed = allowedOrigins.some(allowedOrigin => {
            if (typeof allowedOrigin === 'string') {
                return origin === allowedOrigin;
            }
            if (allowedOrigin instanceof RegExp) {
                return allowedOrigin.test(origin);
            }
            return false;
        });
        
        if (isAllowed) {
            callback(null, true);
        } else {
            console.log(`❌ CORS bloqueado para origen: ${origin}`);
            callback(new Error('No permitido por CORS'));
        }
    },
    methods: ['GET', 'POST', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-API-Key'],
    credentials: true
}));

// Rate limiting más permisivo para Tailscale
const limiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutos
    max: 200, // 200 requests por ventana (más que antes)
    message: {
        error: 'Demasiadas peticiones, intenta de nuevo más tarde.'
    },
    standardHeaders: true,
    legacyHeaders: false,
    // Excluir IPs de Tailscale del rate limiting
    skip: (req) => {
        const clientIP = req.ip || req.connection.remoteAddress;
        return clientIP && clientIP.startsWith('100.'); // IPs de Tailscale
    }
});
app.use('/api/', limiter);

// Middleware para parsing JSON
app.use(express.json({ limit: '10mb' }));

// Middleware de autenticación (opcional)
const authenticateApiKey = (req, res, next) => {
    const apiKey = req.headers['x-api-key'];
    const validApiKey = process.env.API_KEY;
    
    // Si no se define API_KEY en .env, saltar autenticación
    if (!validApiKey) {
        return next();
    }
    
    if (!apiKey || apiKey !== validApiKey) {
        return res.status(401).json({
            success: false,
            error: 'API key inválida o faltante'
        });
    }
    
    next();
};

// Función helper para manejar errores de Ollama
const handleOllamaError = (error, res) => {
    console.error('Error de Ollama:', error.message);
    
    if (error.code === 'ECONNREFUSED') {
        return res.status(503).json({
            success: false,
            error: 'Ollama no está disponible. ¿Está ejecutándose en el puerto 11434?',
            code: 'OLLAMA_UNAVAILABLE'
        });
    }
    
    if (error.response) {
        return res.status(error.response.status).json({
            success: false,
            error: error.response.data?.error || 'Error del servidor Ollama',
            code: 'OLLAMA_ERROR'
        });
    }
    
    return res.status(500).json({
        success: false,
        error: 'Error interno del servidor',
        code: 'INTERNAL_ERROR'
    });
};

// RUTAS DE LA API

// Health Check con información de Tailscale
app.get('/api/health', async (req, res) => {
    try {
        // Verificar si Ollama está disponible
        const ollamaResponse = await axios.get(`${OLLAMA_BASE_URL}/api/tags`, {
            timeout: 5000
        });
        
        res.json({
            success: true,
            status: 'healthy',
            ollama: {
                available: true,
                models: ollamaResponse.data.models?.length || 0
            },
            server: {
                uptime: process.uptime(),
                timestamp: new Date().toISOString(),
                network: networkInfo
            },
            tailscale: {
                ip: tailscaleIP,
                available: !!tailscaleIP
            }
        });
    } catch (error) {
        res.status(503).json({
            success: false,
            status: 'unhealthy',
            ollama: {
                available: false,
                error: error.message
            },
            server: {
                uptime: process.uptime(),
                timestamp: new Date().toISOString(),
                network: networkInfo
            },
            tailscale: {
                ip: tailscaleIP,
                available: !!tailscaleIP
            }
        });
    }
});

// Endpoint específico para información de Tailscale
app.get('/api/tailscale', authenticateApiKey, (req, res) => {
    try {
        const status = execSync('tailscale status --json', { encoding: 'utf8' });
        const statusData = JSON.parse(status);
        
        res.json({
            success: true,
            tailscale: {
                ip: tailscaleIP,
                status: statusData.BackendState,
                peers: Object.keys(statusData.Peer || {}).length,
                version: statusData.Version,
                urls: {
                    api: networkInfo.tailscale,
                    health: `${networkInfo.tailscale}/api/health`
                }
            }
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            error: 'Error obteniendo estado de Tailscale',
            tailscale: {
                ip: tailscaleIP,
                available: !!tailscaleIP
            }
        });
    }
});

// Listar modelos disponibles
app.get('/api/models', authenticateApiKey, async (req, res) => {
    try {
        const response = await axios.get(`${OLLAMA_BASE_URL}/api/tags`, {
            timeout: 10000
        });
        
        const models = response.data.models.map(model => ({
            name: model.name,
            size: model.size,
            digest: model.digest,
            modified_at: model.modified_at,
            details: model.details
        }));
        
        res.json({
            success: true,
            models: models,
            count: models.length
        });
    } catch (error) {
        handleOllamaError(error, res);
    }
});

// Verificar si un modelo específico está disponible
app.get('/api/models/:modelName', authenticateApiKey, async (req, res) => {
    try {
        const { modelName } = req.params;
        const response = await axios.get(`${OLLAMA_BASE_URL}/api/tags`);
        
        const model = response.data.models.find(m => 
            m.name === modelName || m.name.startsWith(modelName + ':')
        );
        
        if (model) {
            res.json({
                success: true,
                model: {
                    name: model.name,
                    size: model.size,
                    digest: model.digest,
                    modified_at: model.modified_at,
                    details: model.details,
                    available: true
                }
            });
        } else {
            res.status(404).json({
                success: false,
                error: `Modelo '${modelName}' no encontrado`,
                available: false
            });
        }
    } catch (error) {
        handleOllamaError(error, res);
    }
});

// Generar respuesta (streaming y no streaming)
app.post('/api/generate', async (req, res) => {
  try {
    const { model = "mistral", prompt } = req.body;

    if (!prompt) {
      return res.status(400).json({ error: "Falta el parámetro 'prompt'." });
    }

    // Llamada a Ollama
    const response = await axios.post(`${OLLAMA_BASE_URL}/api/generate`, {
      model,
      prompt,
      stream: false
    });

    // Verificamos dónde viene el texto
    const text =
      response.data?.response?.trim() ||
      response.data?.trim() ||
      "[sin contenido recibido]";

    res.json({
      id: `ollama-${Date.now()}`,
      object: "text_completion",
      model,
      created: Math.floor(Date.now() / 1000),
      choices: [
        {
          index: 0,
          message: {
            role: "assistant",
            content: text
          },
          finish_reason: "stop"
        }
      ]
    });
  } catch (error) {
    console.error("❌ Error generando texto:", error.message);
    res.status(500).json({
      success: false,
      error: "Error interno del servidor",
      details: error.message
    });
  }
});



// Chat (para conversaciones multi-mensaje)
app.post('/api/chat', authenticateApiKey, async (req, res) => {
    try {
        const { model, messages, options, stream = false } = req.body;
        
        if (!model || !messages || !Array.isArray(messages)) {
            return res.status(400).json({
                success: false,
                error: 'Los campos "model" y "messages" (array) son requeridos'
            });
        }
        
        const requestData = {
            model,
            messages,
            stream,
            ...(options && { options })
        };
        
        if (stream) {
            // Configurar headers para streaming
            res.setHeader('Content-Type', 'text/plain; charset=utf-8');
            res.setHeader('Transfer-Encoding', 'chunked');
            res.setHeader('X-Content-Type-Options', 'nosniff');
            res.setHeader('Cache-Control', 'no-cache');
            res.setHeader('Connection', 'keep-alive');
            
            const ollamaStream = await axios({
                method: 'post',
                url: `${OLLAMA_BASE_URL}/api/chat`,
                data: requestData,
                responseType: 'stream',
                timeout: 300000
            });
            
            ollamaStream.data.on('data', (chunk) => {
                const lines = chunk.toString().split('\n').filter(line => line.trim());
                for (const line of lines) {
                    if (line.trim()) {
                        res.write(line + '\n');
                    }
                }
            });
            
            ollamaStream.data.on('end', () => {
                res.end();
            });
            
            ollamaStream.data.on('error', (error) => {
                console.error('Error en stream:', error);
                if (!res.headersSent) {
                    res.status(500).json({ success: false, error: 'Stream error' });
                } else {
                    res.end();
                }
            });
            
        } else {
            const response = await axios.post(
                `${OLLAMA_BASE_URL}/api/chat`,
                requestData,
                { timeout: 300000 }
            );
            
            res.json({
                success: true,
                ...response.data
            });
        }
        
    } catch (error) {
        if (!res.headersSent) {
            handleOllamaError(error, res);
        }
    }
});

// Ruta para obtener información del sistema
app.get('/api/system', authenticateApiKey, async (req, res) => {
    try {
        res.json({
            success: true,
            system: {
                platform: process.platform,
                arch: process.arch,
                nodeVersion: process.version,
                memory: {
                    used: Math.round(process.memoryUsage().heapUsed / 1024 / 1024),
                    total: Math.round(process.memoryUsage().heapTotal / 1024 / 1024)
                },
                uptime: process.uptime(),
                timestamp: new Date().toISOString(),
                network: networkInfo
            }
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            error: 'Error obteniendo información del sistema'
        });
    }
});

// Middleware para manejar rutas no encontradas
app.use('*', (req, res) => {
    res.status(404).json({
        success: false,
        error: 'Ruta no encontrada',
        availableEndpoints: [
            'GET /api/health',
            'GET /api/tailscale',
            'GET /api/models',
            'GET /api/models/:modelName',
            'POST /api/generate',
            'POST /api/chat',
            'GET /api/system'
        ]
    });
});

// Middleware de manejo de errores global
app.use((error, req, res, next) => {
    console.error('Error no manejado:', error);
    res.status(500).json({
        success: false,
        error: 'Error interno del servidor'
    });
});

// Iniciar servidor en todas las interfaces (0.0.0.0) para Tailscale
app.listen(PORT, '0.0.0.0', () => {
    console.log('🚀 Training.IA Server iniciado');
    console.log('=====================================');
    console.log(`📡 Puerto: ${PORT}`);
    console.log(`🌐 Local: http://localhost:${PORT}`);
    if (tailscaleIP) {
        console.log(`🔗 Tailscale: http://${tailscaleIP}:${PORT}`);
        console.log(`🩺 Health Check: http://${tailscaleIP}:${PORT}/api/health`);
    }
    console.log(`📊 Conectando a Ollama: ${OLLAMA_BASE_URL}`);
    console.log('=====================================');
});

// Manejo de señales para cierre graceful
process.on('SIGTERM', () => {
    console.log('📴 Cerrando servidor gracefully...');
    process.exit(0);
});

process.on('SIGINT', () => {
    console.log('📴 Cerrando servidor gracefully...');
    process.exit(0);
});