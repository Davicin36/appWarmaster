import torneosWarmasterApi from '@/servicios/apiWarmaster';

// ==========================================
// UTILIDADES
// ==========================================

// Mezcla aleatoria uniforme (Fisher-Yates). sort(() => Math.random() - 0.5) no reparte bien
const mezclar = (array) => {
    const a = [...array];
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
};

// Club normalizado: '', '-' o sin club no cuentan como club
const clubDe = (j) => {
    const c = String(j?.club ?? '').trim().toLowerCase();
    return c && c !== '-' ? c : null;
};

const mismoClub = (a, b) => {
    const ca = clubDe(a);
    return !!ca && ca === clubDe(b);
};

const datosJugadorFront = (j, extra = {}) => ({
    id: j.jugador_id,
    jugador_id: j.jugador_id,
    nombre: j.jugador_nombre || j.nombre,
    jugador_nombre: j.jugador_nombre || j.nombre,
    apellidos: j.jugador_apellidos || j.apellidos || '',
    club: j.club || '-',
    ejercito: j.ejercito || '-',
    puntos_victoria: 0,
    puntos_masacre: 0,
    ...extra
});

/**
 * Empareja una lista (de tamaño PAR) intentando que no coincidan jugadores del mismo club.
 * Busca primero una solución sin ningún cruce de club; si no existe, permite 1, luego 2...
 * Devuelve { parejas: [[a, b], ...], cruces }.
 */
const emparejarEvitandoClub = (lista) => {
    const n = lista.length;
    const maxCruces = n / 2;

    for (let permitidos = 0; permitidos <= maxCruces; permitidos++) {
        const usados = new Array(n).fill(false);
        const parejas = [];
        let pasos = 0;
        const LIMITE_PASOS = 50000;   // por si hay muchos jugadores: no bloquear el navegador

        const buscar = (cruces) => {
            if (++pasos > LIMITE_PASOS) return false;

            const i = usados.indexOf(false);
            if (i === -1) return true;           // todos emparejados
            usados[i] = true;

            // Primero los rivales de otro club, después los del mismo club
            const candidatos = [];
            for (let k = i + 1; k < n; k++) if (!usados[k]) candidatos.push(k);
            candidatos.sort((a, b) => Number(mismoClub(lista[i], lista[a])) - Number(mismoClub(lista[i], lista[b])));

            for (const k of candidatos) {
                const cruce = mismoClub(lista[i], lista[k]) ? 1 : 0;
                if (cruces + cruce > permitidos) continue;
                usados[k] = true;
                parejas.push([lista[i], lista[k]]);
                if (buscar(cruces + cruce)) return true;
                parejas.pop();
                usados[k] = false;
            }

            usados[i] = false;
            return false;
        };

        if (buscar(0)) {
            return { parejas, cruces: parejas.filter(([a, b]) => mismoClub(a, b)).length };
        }
    }

    // Sin solución en el límite de pasos: emparejar en orden
    const parejas = [];
    for (let k = 0; k < n; k += 2) parejas.push([lista[k], lista[k + 1]]);
    return { parejas, cruces: parejas.filter(([a, b]) => mismoClub(a, b)).length };
};

// ==========================================
// PRIMERA RONDA: ALEATORIA EVITANDO MISMO CLUB
// ==========================================

/**
 * Primera ronda aleatoria. A poder ser, no se enfrentan jugadores del mismo club.
 * Con número impar de jugadores, uno descansa (BYE): se elige el que permite
 * el reparto con menos cruces de club.
 * @param {number} torneoId
 * @param {Array} participantesRecibidos - (opcional) jugadores ya cargados por la vista
 */
const generarEmparejamientosIniciales = async (torneoId, participantesRecibidos = null) => {
    try {
        let jugadores = participantesRecibidos;
        if (!Array.isArray(jugadores) || jugadores.length === 0) {
            const dataJugadores = await torneosWarmasterApi.obtenerJugadoresTorneo(torneoId);
            jugadores = Array.isArray(dataJugadores) ? dataJugadores : dataJugadores.data || [];
        }

        if (jugadores.length < 2) {
            throw new Error('Se necesitan al menos 2 jugadores para poder generar los emparejamientos');
        }

        const mezclados = mezclar(jugadores);

        let jugadorBye = null;
        let resultado;

        if (mezclados.length % 2 !== 0) {
            // Probar cada jugador como BYE (en orden aleatorio) y quedarse con el mejor reparto
            let mejor = null;
            for (const candidato of mezclados) {
                const resto = mezclados.filter(j => j !== candidato);
                const r = emparejarEvitandoClub(resto);
                if (!mejor || r.cruces < mejor.resultado.cruces) {
                    mejor = { candidato, resultado: r };
                    if (r.cruces === 0) break;   // no se puede mejorar
                }
            }
            jugadorBye = mejor.candidato;
            resultado = mejor.resultado;
        } else {
            resultado = emparejarEvitandoClub(mezclados);
        }

        if (resultado.cruces > 0) {
            console.warn(`⚠️ No se ha podido evitar del todo el mismo club: ${resultado.cruces} mesa(s) con jugadores del mismo club`);
        }

        const emparejamientosRonda1 = resultado.parejas.map(([jug1, jug2], idx) => ({
            mesa: idx + 1,
            // Campos para la base de datos (usuarios.id)
            jugador1_id: jug1.jugador_id,
            jugador2_id: jug2.jugador_id,
            es_bye: 0,
            ronda: 1,
            mismo_club: mismoClub(jug1, jug2),
            // Objetos completos para el frontend
            jugador1: datosJugadorFront(jug1),
            jugador2: datosJugadorFront(jug2)
        }));

        if (jugadorBye) {
            emparejamientosRonda1.push({
                mesa: emparejamientosRonda1.length + 1,
                jugador1_id: jugadorBye.jugador_id,
                jugador2_id: null,
                es_bye: 1,
                ronda: 1,
                mismo_club: false,
                jugador1: datosJugadorFront(jugadorBye),
                jugador2: null
            });
        }

        return emparejamientosRonda1;

    } catch (error) {
        console.error('Error al generar los emparejamientos:', error);
        throw error;
    }
};

//===================================
//EMPAREJAMIENTOS POR SISTEMA SUIZO
//===================================
/**
 * Emparejamientos para siguientes rondas
 * @param {number} torneoId - ID del torneo
 * @param {number} ronda - Número de ronda actual
 * @returns {Promise<Array>} - Array de emparejamientos
 */
export const generarEmparejamientosIndividuales = async (torneoId, ronda, participantes = null) => {
    try {
        ronda = Number(ronda);
        if (!ronda || ronda < 1) {
            throw new Error("Número de ronda no válido.");
        }

        if (ronda === 1) {
            return await generarEmparejamientosIniciales(torneoId, participantes);
        }

        // Obtener clasificación actual
        const responseClasificacion = await torneosWarmasterApi.obtenerClasificacionIndividual(torneoId);
        const clasificacionData = responseClasificacion?.data || responseClasificacion || [];

        if (!Array.isArray(clasificacionData) || clasificacionData.length < 2) {
            throw new Error("Se necesitan al menos 2 jugadores para poder realizar los emparejamientos");
        }

        // ✅ NORMALIZAR CAMPOS
        const clasificacion = clasificacionData.map(j => ({
            ...j,
            jugador_id: Number(j.jugador_id),
            puntos_victoria: Number(j.puntos_victoria_totales ?? j.puntos_victoria) || 0,
            puntos_masacre: Number(j.puntos_masacre_totales ?? j.puntos_masacre) || 0
        }));

        // ✅ Obtener historial de enfrentamientos y BYE anteriores
        let historialSet = new Set();
        let jugadoresConBye = new Set();
        let historialArray = [];

        try {
            const historial = await torneosWarmasterApi.obtenerPartidasTorneo(torneoId);
            historialArray = Array.isArray(historial) ? historial : [];

            // Las partidas guardan el id de inscripción en jugadorX_id;
            // la clasificación usa el id de usuario (jugadorX_usuario_id)
            const idUsuario = (p, n) => {
                const v = p[`jugador${n}_usuario_id`] ?? p[`jugador${n}_id`];
                return v === null || v === undefined ? null : Number(v);
            };

            // Construir set de enfrentamientos
            historialSet = new Set(
                historialArray
                    .filter(e => idUsuario(e, 2) !== null && !Number(e.es_bye))
                    .flatMap(e => [
                        `${idUsuario(e, 1)}-${idUsuario(e, 2)}`,
                        `${idUsuario(e, 2)}-${idUsuario(e, 1)}`
                    ])
            );
            
            // Identificar jugadores que ya tuvieron BYE
            historialArray.forEach(p => {
                if (idUsuario(p, 2) === null || Number(p.es_bye) === 1) {
                    jugadoresConBye.add(idUsuario(p, 1));
                }
            });

        } catch (error) {
            console.warn('⚠️ No se pudo obtener historial:', error.message);
        }

        // Ordenar por puntos (de mayor a menor)
        const jugadoresOrdenados = [...clasificacion].sort((a, b) => {
            if (b.puntos_victoria !== a.puntos_victoria) {
                return b.puntos_victoria - a.puntos_victoria;
            }
            return b.puntos_masacre - a.puntos_masacre;
        });

        const emparejamientos = [];
        const emparejados = new Set();

        // 🎯 PASO 1: Si hay número impar, asignar BYE PRIMERO
        if (jugadoresOrdenados.length % 2 !== 0) {
            
            // Filtrar jugadores sin BYE previo
            const jugadoresSinBye = jugadoresOrdenados.filter(j => 
                !jugadoresConBye.has(j.jugador_id)
            );

            if (jugadoresSinBye.length > 0) {
                // Ordenar por MENOS puntos (invertir orden)
                const jugadoresPorMenosPuntos = [...jugadoresSinBye].sort((a, b) => {
                    if (a.puntos_victoria !== b.puntos_victoria) {
                        return a.puntos_victoria - b.puntos_victoria; // Menor primero
                    }
                    return a.puntos_masacre - b.puntos_masacre;
                });

                // Asignar BYE al jugador con menos puntos
                const jugadorBye = jugadoresPorMenosPuntos[0];
                
                emparejamientos.push({
                    jugador1_id: jugadorBye.jugador_id,
                    jugador2_id: null,
                    es_bye: 1
                });
                
                emparejados.add(jugadorBye.jugador_id);
                jugadoresConBye.add(jugadorBye.jugador_id);
            } else {
                // 🚨 CASO EXTREMO: Todos ya tuvieron BYE
                console.warn('⚠️ TODOS los jugadores ya tuvieron BYE. Asignando segundo BYE al de menor puntuación.');
                
                // Ordenar TODOS por menor puntuación
                const todosOrdenadosPorMenos = [...jugadoresOrdenados].sort((a, b) => {
                    if (a.puntos_victoria !== b.puntos_victoria) {
                        return a.puntos_victoria - b.puntos_victoria;
                    }
                    return a.puntos_masacre - b.puntos_masacre;
                });

                const jugadorBye = todosOrdenadosPorMenos[0];
                
                console.warn(`⚠️ Segundo BYE asignado a ${jugadorBye.jugador_nombre || jugadorBye.nombre}`);
                
                emparejamientos.push({
                    jugador1_id: jugadorBye.jugador_id,
                    jugador2_id: null,
                    es_bye: 1
                });
                
                emparejados.add(jugadorBye.jugador_id);
            }
        }

        // 🎯 PASO 2: Emparejar al resto de jugadores (ahora son número PAR)
        const puedenEnfrentarse = (j1, j2) => {
            const enf1 = `${j1.jugador_id}-${j2.jugador_id}`;
            const enf2 = `${j2.jugador_id}-${j1.jugador_id}`;
            return !historialSet.has(enf1) && !historialSet.has(enf2);
        };

        for (let i = 0; i < jugadoresOrdenados.length; i++) {
            const jugador1 = jugadoresOrdenados[i];
            
            if (emparejados.has(jugador1.jugador_id)) {
                continue;
            }
            
            // Contar cuántos jugadores quedan sin emparejar
            const jugadoresSinEmparejar = jugadoresOrdenados.filter(j => 
                !emparejados.has(j.jugador_id)
            );
            
            let jugador2 = null;
            
            // 🔥 Si quedan 4 o menos jugadores sin emparejar, aplicar lógica especial
            if (jugadoresSinEmparejar.length <= 4 && jugadoresSinEmparejar.length >= 2) {
                           
                // Intentar emparejar con alguien que NO hayan enfrentado
                let mejorOpcion = null;
                let distanciaMinima = Infinity;
                
                for (let j = i + 1; j < jugadoresOrdenados.length; j++) {
                    const candidato = jugadoresOrdenados[j];
                    
                    if (emparejados.has(candidato.jugador_id)) {
                        continue;
                    }
                    
                    if (puedenEnfrentarse(jugador1, candidato)) {
                        // Calcular "distancia" en la clasificación
                        const distancia = Math.abs(
                            (jugador1.puntos_victoria + jugador1.puntos_masacre) - 
                            (candidato.puntos_victoria + candidato.puntos_masacre)
                        );
                        
                        if (distancia < distanciaMinima) {
                            distanciaMinima = distancia;
                            mejorOpcion = candidato;
                        }
                    }
                }
                
                if (mejorOpcion) {
                    jugador2 = mejorOpcion;
                } else {
                    // Si no hay opción sin rematch, buscar el mejor candidato aunque sea rematch
                    for (let j = i + 1; j < jugadoresOrdenados.length; j++) {
                        const candidato = jugadoresOrdenados[j];
                        if (!emparejados.has(candidato.jugador_id)) {
                            jugador2 = candidato;
                            console.warn(`⚠️ REMATCH FORZADO (últimos 4): ${jugador1.jugador_nombre} vs ${jugador2.jugador_nombre}`);
                            break;
                        }
                    }
                }
            } else {
                // Lógica normal para cuando hay más de 4 jugadores
                let mejorCandidato = null;

                // Buscar rival sin rematch
                for (let j = i + 1; j < jugadoresOrdenados.length; j++) {
                    const candidato = jugadoresOrdenados[j];
                    
                    if (emparejados.has(candidato.jugador_id)) {
                        continue;
                    }

                    if (puedenEnfrentarse(jugador1, candidato)) {
                        jugador2 = candidato;
                        break;
                    } else if (!mejorCandidato) {
                        mejorCandidato = candidato;
                    }
                }

                // Si no hay rival sin rematch, aceptar rematch como último recurso
                if (!jugador2 && mejorCandidato) {
                    jugador2 = mejorCandidato;
                    console.warn(`⚠️ REMATCH FORZADO: ${jugador1.jugador_nombre} vs ${jugador2.jugador_nombre}`);
                }
            }

            // Emparejar
            if (jugador2) {
                emparejamientos.push({
                    jugador1_id: jugador1.jugador_id,
                    jugador2_id: jugador2.jugador_id,
                    es_bye: 0
                });
                
                emparejados.add(jugador1.jugador_id);
                emparejados.add(jugador2.jugador_id);
            } else {
                console.error(`🚨 ERROR: ${jugador1.jugador_nombre || jugador1.nombre} quedó sin rival`);
            }
        }

        // 🎯 PASO 3: ENRIQUECER con datos completos para el frontend
        const emparejamientosCompletos = emparejamientos.map((emp, index) => {
            const jugador1Data = jugadoresOrdenados.find(j => j.jugador_id === emp.jugador1_id);
            const jugador2Data = emp.jugador2_id 
                ? jugadoresOrdenados.find(j => j.jugador_id === emp.jugador2_id)
                : null;

            return {
                mesa: index + 1,
                jugador1_id: emp.jugador1_id,
                jugador2_id: emp.jugador2_id,
                es_bye: emp.es_bye,
                ronda: ronda,
                jugador1: jugador1Data ? {
                    id: jugador1Data.jugador_id,
                    jugador_id: jugador1Data.jugador_id,
                    nombre: jugador1Data.jugador_nombre || jugador1Data.nombre,
                    jugador_nombre: jugador1Data.jugador_nombre || jugador1Data.nombre,
                    apellidos: jugador1Data.jugador_apellidos || jugador1Data.apellidos || '',
                    club: jugador1Data.club || '-',
                    ejercito: jugador1Data.ejercito || '-',
                    puntos_victoria: jugador1Data.puntos_victoria || 0,
                    puntos_masacre: jugador1Data.puntos_masacre || 0
                } : null,
                jugador2: jugador2Data ? {
                    id: jugador2Data.jugador_id,
                    jugador_id: jugador2Data.jugador_id,
                    nombre: jugador2Data.jugador_nombre || jugador2Data.nombre,
                    jugador_nombre: jugador2Data.jugador_nombre || jugador2Data.nombre,
                    apellidos: jugador2Data.jugador_apellidos || jugador2Data.apellidos || '',
                    club: jugador2Data.club || '-',
                    ejercito: jugador2Data.ejercito || '-',
                    puntos_victoria: jugador2Data.puntos_victoria || 0,
                    puntos_masacre: jugador2Data.puntos_masacre || 0
                } : null
            };
        });

        return emparejamientosCompletos;
        
    } catch (error) {
        console.error("❌ Error al generar emparejamientos suizos:", error.message || error);
        throw error;
    }
};