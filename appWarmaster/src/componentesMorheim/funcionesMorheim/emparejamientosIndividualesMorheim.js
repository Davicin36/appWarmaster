import torneosMorheimApi from '@/servicios/apiMorheim';

// =====================================================
// EMPAREJAMIENTOS MORDHEIM
// - Ronda 1: aleatoria, evitando jugadores del mismo club
// - Rondas 2+: sistema suizo
//     Orden: 1º puntos de victoria (ya incluyen los puntos de partida),
//            2º a igualdad de PV, MÁS valor de banda,
//            3º a igualdad de valor de banda, MENOS minis (0 = sin dato → detrás)
//     Sin repetir enfrentamientos (salvo que sea imposible)
// - Jugadores impares: BYE
//     Ronda 1 → aleatorio
//     Rondas 2+ → el peor clasificado que aún no haya tenido BYE
// =====================================================

const MAX_INTENTOS_RONDA1 = 500;     // barajados que se prueban para evitar clubes
const MAX_PASOS_BACKTRACKING = 200000; // límite de seguridad del suizo

// ==========================================
// UTILIDADES
// ==========================================

const extraerArray = (respuesta) => {
    if (Array.isArray(respuesta)) return respuesta;
    if (Array.isArray(respuesta?.data)) return respuesta.data;
    if (Array.isArray(respuesta?.data?.partidas)) return respuesta.data.partidas;
    if (Array.isArray(respuesta?.partidas)) return respuesta.partidas;
    return [];
};

// Club normalizado. Sin club (vacío, '-', null) → null = no choca con nadie
const normalizarClub = (club) => {
    if (!club) return null;
    const c = String(club).trim().toLowerCase();
    return c === '' || c === '-' ? null : c;
};

const mismoClub = (a, b) => {
    const c1 = normalizarClub(a.club);
    const c2 = normalizarClub(b.club);
    return c1 !== null && c1 === c2;
};

const barajar = (array) => {
    // Fisher-Yates (el sort con Math.random no es aleatorio de verdad)
    const copia = [...array];
    for (let i = copia.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copia[i], copia[j]] = [copia[j], copia[i]];
    }
    return copia;
};

const nombreDe = (j) => j?.jugador_nombre || j?.nombre || `ID ${j?.jugador_id}`;

// Orden suizo (el mismo que la clasificación del backend):
//  puntos de victoria ↓ (incluyen puntos de partida), valor de banda ↓, minis ↑ (0 = sin dato → detrás)
const minisParaOrden = (j) => (Number(j.cantidad_minis) > 0 ? Number(j.cantidad_minis) : Infinity);

const compararClasificacion = (a, b) =>
    (Number(b.puntos_victoria) - Number(a.puntos_victoria)) ||
    (Number(b.valor_banda) - Number(a.valor_banda)) ||
    (minisParaOrden(a) - minisParaOrden(b) || 0);

// Datos del jugador en el formato que espera el frontend
const formatearJugador = (j) => {
    if (!j) return null;
    return {
        id: j.jugador_id,
        participacion_id: j.id,
        jugador_id: j.jugador_id,
        nombre: nombreDe(j),
        jugador_nombre: nombreDe(j),
        apellidos: j.jugador_apellidos || j.apellidos || '',
        club: j.club || '-',
        ejercito: j.nombre_ejercito || j.ejercito || '-',
        banda: j.banda || '-',
        puntos_victoria: j.puntos_victoria || 0,
        valor_banda: j.valor_banda || 0,
        cantidad_minis: j.cantidad_minis || 0,
        puntos_masacre: 0 // compatibilidad con componentes compartidos
    };
};

const construirEmparejamientos = (pares, jugadorBye, ronda) => {
    const resultado = pares.map(([j1, j2], index) => ({
        mesa: index + 1,
        jugador1_id: j1.jugador_id,
        jugador2_id: j2.jugador_id,
        es_bye: 0,
        ronda,
        jugador1: formatearJugador(j1),
        jugador2: formatearJugador(j2)
    }));

    if (jugadorBye) {
        resultado.push({
            mesa: resultado.length + 1,
            jugador1_id: jugadorBye.jugador_id,
            jugador2_id: null,
            es_bye: 1,
            ronda,
            jugador1: formatearJugador(jugadorBye),
            jugador2: null
        });
    }

    return resultado;
};

// ==========================================
// RONDA 1: ALEATORIA SIN MISMO CLUB
// ==========================================

const emparejarSinClubes = (jugadores) => {
    let mejor = null;

    for (let intento = 0; intento < MAX_INTENTOS_RONDA1; intento++) {
        const pendientes = barajar(jugadores);
        const pares = [];
        let conflictos = 0;

        while (pendientes.length >= 2) {
            const j1 = pendientes.shift();

            // Buscar el primer rival de otro club
            let idx = pendientes.findIndex(c => !mismoClub(j1, c));
            if (idx === -1) {
                idx = 0; // no queda nadie de otro club → se fuerza
                conflictos++;
            }

            const [j2] = pendientes.splice(idx, 1);
            pares.push([j1, j2]);
        }

        const bye = pendientes[0] || null; // si es impar, queda uno

        if (!mejor || conflictos < mejor.conflictos) {
            mejor = { pares, bye, conflictos };
        }
        if (conflictos === 0) break;
    }

    if (mejor.conflictos > 0) {
        console.warn(`⚠️ Ronda 1: imposible evitar ${mejor.conflictos} emparejamiento(s) del mismo club`);
    }

    return mejor;
};

const generarEmparejamientosIniciales = async (torneoId) => {
    const dataJugadores = await torneosMorheimApi.obtenerJugadoresTorneo(torneoId);
    const jugadores = extraerArray(dataJugadores).map(j => ({
        ...j,
        puntos_victoria: 0,
        valor_banda: Number(j.valor_banda) || 0,
        cantidad_minis: Number(j.cantidad_minis) || 0
    }));

    if (jugadores.length < 2) {
        throw new Error('Se necesitan al menos 2 jugadores para poder generar los emparejamientos');
    }

    const { pares, bye } = emparejarSinClubes(jugadores);

    if (bye) console.log(`🎲 BYE ronda 1: ${nombreDe(bye)}`);

    return construirEmparejamientos(pares, bye, 1);
};

// ==========================================
// RONDAS 2+: SISTEMA SUIZO
// ==========================================

/**
 * Empareja la lista (ya ordenada) por backtracking:
 * cada jugador busca rival lo más cerca posible en la clasificación
 * sin repetir enfrentamiento. Si un camino deja a alguien sin rival,
 * deshace y prueba el siguiente candidato.
 */
const emparejarSuizo = (ordenados, yaJugaron) => {
    let pasos = 0;

    const backtrack = (pendientes) => {
        if (pendientes.length === 0) return [];
        if (++pasos > MAX_PASOS_BACKTRACKING) return null;

        const [j1, ...resto] = pendientes;

        for (let i = 0; i < resto.length; i++) {
            const j2 = resto[i];
            if (yaJugaron(j1, j2)) continue;

            const restantes = [...resto.slice(0, i), ...resto.slice(i + 1)];
            const sub = backtrack(restantes);
            if (sub) return [[j1, j2], ...sub];
        }
        return null;
    };

    return backtrack(ordenados);
};

// Plan B si no hay forma de evitar repetir: voraz con el siguiente disponible
const emparejarForzado = (ordenados, yaJugaron) => {
    const pendientes = [...ordenados];
    const pares = [];

    while (pendientes.length >= 2) {
        const j1 = pendientes.shift();
        let idx = pendientes.findIndex(c => !yaJugaron(j1, c));
        if (idx === -1) {
            idx = 0;
            console.warn(`⚠️ REMATCH FORZADO: ${nombreDe(j1)} vs ${nombreDe(pendientes[0])}`);
        }
        const [j2] = pendientes.splice(idx, 1);
        pares.push([j1, j2]);
    }
    return pares;
};

export const generarEmparejamientosIndividuales = async (torneoId, ronda, participantes = []) => {
    try {
        if (!ronda || ronda < 1) {
            throw new Error('Número de ronda no válido.');
        }

        if (ronda === 1) {
            return await generarEmparejamientosIniciales(torneoId);
        }

        // ---------- 1. Datos ----------
        const [respClasificacion, respJugadores, respPartidas] = await Promise.all([
            torneosMorheimApi.obtenerClasificacionIndividual(torneoId),
            torneosMorheimApi.obtenerJugadoresTorneo(torneoId),
            torneosMorheimApi.obtenerPartidasTorneo(torneoId).catch(err => {
                console.warn('⚠️ No se pudo obtener historial:', err.message);
                return [];
            })
        ]);

        const clasificacionData = extraerArray(respClasificacion);
        const jugadoresData = extraerArray(respJugadores);
        const partidas = extraerArray(respPartidas);

        // Datos de inscripción (valor_banda, cantidad_minis, club...) por jugador_id
        const inscripciones = {};
        [...participantes, ...jugadoresData].forEach(j => {
            if (j?.jugador_id) inscripciones[j.jugador_id] = { ...inscripciones[j.jugador_id], ...j };
        });

        // Mapa id de inscripción → usuarios.id (por si las partidas guardan el id de inscripción)
        const mapaIds = {};
        Object.values(inscripciones).forEach(j => {
            if (j.id && j.jugador_id) mapaIds[j.id] = j.jugador_id;
        });
        const normalizarId = (id) => (id == null ? null : (mapaIds[id] || id));

        // Si la clasificación viene vacía (nadie ha puntuado), usar los inscritos
        const base = clasificacionData.length > 0 ? clasificacionData : jugadoresData;

        const clasificacion = base.map(j => {
            const insc = inscripciones[j.jugador_id] || {};
            return {
                ...insc,
                ...j,
                // Los puntos de victoria ya incluyen los puntos de partida (los suma el backend)
                puntos_victoria: Number(j.puntos_victoria_totales ?? j.puntos_victoria ?? 0),
                valor_banda: Number(j.valor_banda ?? insc.valor_banda ?? 0),
                cantidad_minis: Number(j.cantidad_minis ?? insc.cantidad_minis ?? 0),
                club: j.club ?? insc.club
            };
        });

        if (clasificacion.length < 2) {
            throw new Error('Se necesitan al menos 2 jugadores para poder realizar los emparejamientos');
        }

        // ---------- 2. Historial ----------
        const historialSet = new Set();
        const jugadoresConBye = new Set();

        partidas.forEach(p => {
            // El backend ya devuelve el usuarios.id en jugadorX_usuario_id; si no, se traduce
            const j1 = Number(p.jugador1_usuario_id ?? normalizarId(p.jugador1_id));
            const j2 = p.jugador2_id ? Number(p.jugador2_usuario_id ?? normalizarId(p.jugador2_id)) : null;

            if (!j2 || Number(p.es_bye) === 1) {
                jugadoresConBye.add(j1);
            } else {
                historialSet.add(`${j1}-${j2}`);
                historialSet.add(`${j2}-${j1}`);
            }
        });

        const yaJugaron = (a, b) => historialSet.has(`${Number(a.jugador_id)}-${Number(b.jugador_id)}`);

        // ---------- 3. Ordenar ----------
        const ordenados = [...clasificacion].sort(compararClasificacion);

        console.log(`📊 Clasificación ronda ${ronda}:`,
            ordenados.map(j => `${nombreDe(j)} (PV ${j.puntos_victoria} | VB ${j.valor_banda} | Minis ${j.cantidad_minis})`));

        // ---------- 4. BYE + emparejamiento ----------
        let pares = null;
        let jugadorBye = null;

        if (ordenados.length % 2 !== 0) {
            // Candidatos al BYE: de peor a mejor clasificado, primero los que no lo han tenido
            const desdeAbajo = [...ordenados].reverse();
            const candidatos = [
                ...desdeAbajo.filter(j => !jugadoresConBye.has(Number(j.jugador_id))),
                ...desdeAbajo.filter(j => jugadoresConBye.has(Number(j.jugador_id)))
            ];

            // Probar cada candidato hasta que el resto se pueda emparejar sin repetir
            for (const candidato of candidatos) {
                const resto = ordenados.filter(j => j.jugador_id !== candidato.jugador_id);
                const resultado = emparejarSuizo(resto, yaJugaron);
                if (resultado) {
                    jugadorBye = candidato;
                    pares = resultado;
                    break;
                }
            }

            // Si nadie permite evitar repeticiones, BYE al primer candidato y forzar
            if (!pares) {
                jugadorBye = candidatos[0];
                const resto = ordenados.filter(j => j.jugador_id !== jugadorBye.jugador_id);
                pares = emparejarForzado(resto, yaJugaron);
            }

            if (jugadoresConBye.has(Number(jugadorBye.jugador_id))) {
                console.warn(`⚠️ ${nombreDe(jugadorBye)} recibe un segundo BYE`);
            }
            console.log(`🎲 BYE ronda ${ronda}: ${nombreDe(jugadorBye)}`);

        } else {
            pares = emparejarSuizo(ordenados, yaJugaron) || emparejarForzado(ordenados, yaJugaron);
        }

        // Mesa 1 = jugadores mejor clasificados
        return construirEmparejamientos(pares, jugadorBye, ronda);

    } catch (error) {
        console.error('❌ Error al generar emparejamientos suizos:', error.message || error);
        throw error;
    }
};