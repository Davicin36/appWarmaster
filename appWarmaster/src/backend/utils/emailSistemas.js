// =====================================================
// CONFIGURACIÓN DE SISTEMAS PARA LOS EMAILS
// Única fuente de verdad: la usan
//   - emailInvitarTorneoInd.js   (invitación de jugadores)
//   - emailInvitarOrganizador.js (invitación de organizadores)
//   - emailComunicaciones.js     (correos del organizador a participantes)
//
// Para añadir un sistema nuevo, añade aquí su bloque.
// La clave es el valor de "sistema" en la BD, en MAYÚSCULAS.
// =====================================================

export const CONFIG_SISTEMAS = {
    SAGA: {
        nombre: 'SAGA',
        color: '#667eea',
        gradiente: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
        admiteEquipos: true,
        puntos: {
            campo: 'puntos_banda',
            label: { es: '⚔️ Puntos de banda:', en: '⚔️ Warband points:' },
            unidad: { es: 'puntos', en: 'points' }
        },
        campos: [
            { clave: 'epoca', label: { es: 'Época:', en: 'Era:' } },
            { clave: 'banda', label: { es: 'Banda:', en: 'Warband:' } }
        ]
    },

    MORDHEIM: {
        nombre: 'Mordheim',
        color: '#8d6e63',
        gradiente: 'linear-gradient(135deg, #5d4037 0%, #8d6e63 100%)',
        admiteEquipos: false,
        puntos: {
            campo: 'puntos_ejercito',
            label: { es: '💰 Valor máximo de banda:', en: '💰 Maximum warband value:' },
            unidad: { es: 'coronas', en: 'crowns' }
        },
        campos: [
            { clave: 'banda',        label: { es: 'Banda:',              en: 'Warband:' } },
            { clave: 'nombre_banda', label: { es: 'Nombre de la banda:', en: 'Warband name:' } }
        ]
    },

    WARMASTER: {
        nombre: 'Warmaster',
        color: '#f5576c',
        gradiente: 'linear-gradient(135deg, #f093fb 0%, #f5576c 100%)',
        admiteEquipos: false,
        puntos: {
            campo: 'puntos_ejercito',
            label: { es: '⚔️ Puntos de ejército:', en: '⚔️ Army points:' },
            unidad: { es: 'puntos', en: 'points' }
        },
        campos: [
            { clave: 'ejercito', label: { es: 'Ejército:', en: 'Army:' } }
        ]
    },

    FOW: {
        nombre: 'Flames of War',
        color: '#fa709a',
        gradiente: 'linear-gradient(135deg, #fa709a 0%, #fee140 100%)',
        admiteEquipos: false,
        puntos: {
            campo: 'puntos_ejercito',
            label: { es: '⚔️ Puntos de ejército:', en: '⚔️ Army points:' },
            unidad: { es: 'puntos', en: 'points' }
        },
        campos: [
            { clave: 'ejercito', label: { es: 'Ejército:', en: 'Army:' } },
            { clave: 'bando',    label: { es: 'Bando:',    en: 'Side:' } },
            { clave: 'epoca',    label: { es: 'Época:',    en: 'Period:' } }
        ]
    },

    EPIC: {
        nombre: 'Epic',
        color: '#43a047',
        gradiente: 'linear-gradient(135deg, #2e7d32 0%, #66bb6a 100%)',
        admiteEquipos: false,
        puntos: {
            campo: 'puntos_ejercito',
            label: { es: '⚔️ Puntos de ejército:', en: '⚔️ Army points:' },
            unidad: { es: 'puntos', en: 'points' }
        },
        campos: [
            { clave: 'ejercito',        label: { es: 'Ejército:',            en: 'Army:' } },
            { clave: 'nombre_ejercito', label: { es: 'Nombre del ejército:', en: 'Army name:' } }
        ]
    },

    DRACULA: {
        nombre: "Dracula's America",
        color: '#8e24aa',
        gradiente: 'linear-gradient(135deg, #4a148c 0%, #b71c1c 100%)',
        admiteEquipos: false,
        puntos: {
            campo: 'puntos_banda',
            label: { es: '⚔️ Puntos de banda:', en: '⚔️ Posse points:' },
            unidad: { es: 'puntos', en: 'points' }
        },
        campos: [
            { clave: 'banda',        label: { es: 'Banda:',              en: 'Posse:' } },
            { clave: 'nombre_banda', label: { es: 'Nombre de la banda:', en: 'Posse name:' } }
        ]
    }
};

// Alias (nombres alternativos que pueden llegar)
CONFIG_SISTEMAS['FLAMES OF WAR'] = CONFIG_SISTEMAS.FOW;
CONFIG_SISTEMAS.FLAMES = CONFIG_SISTEMAS.FOW;
CONFIG_SISTEMAS.MORHEIM = CONFIG_SISTEMAS.MORDHEIM;
CONFIG_SISTEMAS["DRACULA'S AMERICA"] = CONFIG_SISTEMAS.DRACULA;

// Sistema desconocido: se envía igual, con estilo neutro y sin datos específicos
const CONFIG_GENERICA = {
    nombre: null,
    color: '#667eea',
    gradiente: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
    admiteEquipos: true,
    puntos: null,
    campos: []
};

export const obtenerConfigSistema = (sistema) => {
    const config = CONFIG_SISTEMAS[String(sistema || '').trim().toUpperCase()] || CONFIG_GENERICA;
    return { ...config, nombre: config.nombre || sistema || '' };
};

// Evita que nombres o mensajes con < > & " rompan el HTML del correo
export const escaparHtml = (texto) => String(texto ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

// Acepta Date, 'YYYY-MM-DD' o un texto ya formateado ('19/12/2026')
export const formatearFechaEmail = (fecha, lang = 'es', largo = false) => {
    if (!fecha) return null;
    if (typeof fecha === 'string' && !/^\d{4}-\d{2}-\d{2}/.test(fecha)) return fecha; // ya viene formateada

    const d = new Date(fecha);
    if (Number.isNaN(d.getTime())) return String(fecha);

    const locale = lang === 'en' ? 'en-GB' : 'es-ES';
    return largo
        ? d.toLocaleDateString(locale, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })
        : d.toLocaleDateString(locale);
};