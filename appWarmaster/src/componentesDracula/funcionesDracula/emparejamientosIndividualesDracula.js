import torneosDraculaApi from '@/servicios/apiDracula';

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
    banda: j.banda || '-',
    puntos_victoria: 0,
    puntos_ronda: 0,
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
// PUNTOS Y MESAS DE VARIOS JUGADORES
// ==========================================

// Mayor primero: Puntos de Ronda (puntos del torneo) y, a igualdad, Puntos de Victoria
const compararPuntos = (a, b) =>
    (Number(b.puntos_ronda) || 0) - (Number(a.puntos_ronda) || 0) ||
    (Number(b.puntos_victoria) || 0) - (Number(a.puntos_victoria) || 0);

/**
 * Historial de rivales (por id de usuario) y jugadores que ya tuvieron BYE.
 * Sirve para mesas de 2 y de 3-4 jugadores (usa la lista "jugadores" de cada partida).
 */
const historialDracula = (partidas) => {
    const rivales = new Set();
    const conBye = new Set();

    partidas.forEach(p => {
        let ids = Array.isArray(p.jugadores) && p.jugadores.length > 0
            ? p.jugadores.map(j => Number(j.usuario_id ?? j.id))
            : [1, 2, 3, 4]
                .map(n => p[`jugador${n}_usuario_id`] ?? (n === 1 ? p.jugador1_id : null))
                .filter(v => v !== null && v !== undefined)
                .map(Number);
        ids = ids.filter(v => !Number.isNaN(v));

        if (ids.length <= 1 || Number(p.es_bye) === 1) {
            if (ids[0] !== undefined) conBye.add(ids[0]);
            return;
        }
        ids.forEach(a => ids.forEach(b => { if (a !== b) rivales.add(`${a}-${b}`); }));
    });

    return { rivales, conBye };
};

/**
 * Tamaños de mesa lo más iguales posible, sin pasar de "porMesa" ni bajar de 2.
 * 10 jugadores a 4 → [4, 3, 3] · 7 a 4 → [4, 3] · 5 a 3 → [3, 2]
 */
const tamanosMesas = (total, porMesa) => {
    const mesas = Math.ceil(total / porMesa);
    const base = Math.floor(total / mesas);
    const conUnoMas = total % mesas;
    return Array.from({ length: mesas }, (_, i) => base + (i < conUnoMas ? 1 : 0));
};

const datosMesaFront = (j) => ({
    id: j.jugador_id,
    jugador_id: j.jugador_id,
    nombre: j.jugador_nombre || j.nombre,
    jugador_nombre: j.jugador_nombre || j.nombre,
    apellidos: j.jugador_apellidos || j.apellidos || '',
    nombre_alias: j.nombre_alias || null,
    club: j.club || '-',
    banda: j.banda || '-',
    puntos_victoria: Number(j.puntos_victoria) || 0,
    puntos_ronda: Number(j.puntos_ronda) || 0
});

// Una mesa en el formato que usa la vista (jugador1_id ... jugador4_id = usuarios.id)
const construirMesa = (miembros, indice, ronda) => {
    const mesa = {
        mesa: indice + 1,
        es_bye: miembros.length === 1 ? 1 : 0,
        ronda,
        jugadores: miembros.map(datosMesaFront)
    };
    [1, 2, 3, 4].forEach(n => {
        const j = miembros[n - 1];
        mesa[`jugador${n}_id`] = j ? j.jugador_id : null;
        mesa[`jugador${n}`] = j ? datosMesaFront(j) : null;
    });
    mesa.mismo_club = miembros.some((a, i) => miembros.some((b, k) => k > i && mismoClub(a, b)));
    return mesa;
};

const crucesClub = (mesa, candidato) => mesa.filter(m => mismoClub(m, candidato)).length;

/**
 * Primera ronda con mesas de 3-4: al azar, intentando que no coincidan jugadores del mismo club.
 * Se prueban varios repartos y se queda el que menos coincidencias de club tenga.
 */
const generarMesasIniciales = async (torneoId, participantesRecibidos, porMesa) => {
    let jugadores = participantesRecibidos;
    if (!Array.isArray(jugadores) || jugadores.length === 0) {
        const data = await torneosDraculaApi.obtenerJugadoresTorneo(torneoId);
        jugadores = Array.isArray(data) ? data : data.data || [];
    }
    if (jugadores.length < 2) {
        throw new Error('Se necesitan al menos 2 jugadores para poder generar los emparejamientos');
    }

    const tamanos = tamanosMesas(jugadores.length, porMesa);
    let mejor = null;

    for (let intento = 0; intento < 300; intento++) {
        const restantes = mezclar(jugadores);
        const mesas = [];
        let cruces = 0;

        for (const tamano of tamanos) {
            const mesa = [restantes.shift()];
            while (mesa.length < tamano) {
                // El primero (en orden aleatorio) con menos jugadores de su club en la mesa
                let idx = 0, menor = Infinity;
                restantes.forEach((c, i) => {
                    const v = crucesClub(mesa, c);
                    if (v < menor) { menor = v; idx = i; }
                });
                cruces += menor;
                mesa.push(restantes.splice(idx, 1)[0]);
            }
            mesas.push(mesa);
        }

        if (!mejor || cruces < mejor.cruces) mejor = { mesas, cruces };
        if (cruces === 0) break;
    }

    if (mejor.cruces > 0) {
        console.warn(`⚠️ No se ha podido evitar del todo el mismo club: ${mejor.cruces} coincidencia(s)`);
    }

    return mejor.mesas.map((m, i) => construirMesa(m, i, 1));
};

/**
 * Rondas siguientes con mesas de 3-4: se agrupan jugadores con puntuación parecida
 * (de arriba abajo en la clasificación) evitando, si se puede, repetir rivales.
 */
const mesasPorPuntos = (ordenados, porMesa, rivales, ronda) => {
    const yaSeEnfrentaron = (a, b) => rivales.has(`${a.jugador_id}-${b.jugador_id}`);
    const tamanos = tamanosMesas(ordenados.length, porMesa);
    const restantes = [...ordenados];
    const mesas = [];

    for (const tamano of tamanos) {
        const mesa = [restantes.shift()];
        while (mesa.length < tamano) {
            // Coste: rivales repetidos pesan mucho; después, lo lejos que esté en la clasificación
            let idx = 0, menorCoste = Infinity;
            restantes.forEach((c, i) => {
                const repetidos = mesa.filter(m => yaSeEnfrentaron(m, c)).length;
                const coste = repetidos * 1000 + i;
                if (coste < menorCoste) { menorCoste = coste; idx = i; }
            });
            mesa.push(restantes.splice(idx, 1)[0]);
        }
        mesas.push(mesa);
    }

    // Mejora: intercambiar jugadores entre mesas mientras baje el coste
    // (rivales repetidos pesan mucho; después, que la mesa tenga puntuaciones parecidas)
    const posicion = new Map(ordenados.map((j, i) => [j.jugador_id, i]));
    const costeMesa = (mesa) => {
        let repetidos = 0;
        mesa.forEach((a, i) => mesa.forEach((b, k) => { if (k > i && yaSeEnfrentaron(a, b)) repetidos++; }));
        const pos = mesa.map(j => posicion.get(j.jugador_id));
        return repetidos * 1000 + (Math.max(...pos) - Math.min(...pos));
    };

    let mejora = true, vueltas = 0;
    while (mejora && vueltas++ < 50) {
        mejora = false;
        for (let x = 0; x < mesas.length; x++) {
            for (let y = x + 1; y < mesas.length; y++) {
                for (let i = 0; i < mesas[x].length; i++) {
                    for (let k = 0; k < mesas[y].length; k++) {
                        const antes = costeMesa(mesas[x]) + costeMesa(mesas[y]);
                        [mesas[x][i], mesas[y][k]] = [mesas[y][k], mesas[x][i]];
                        const despues = costeMesa(mesas[x]) + costeMesa(mesas[y]);
                        if (despues < antes) { mejora = true; }
                        else { [mesas[x][i], mesas[y][k]] = [mesas[y][k], mesas[x][i]]; }
                    }
                }
            }
        }
    }

    const conRepetidos = mesas.filter(m => costeMesa(m) >= 1000).length;
    if (conRepetidos > 0) console.warn(`⚠️ ${conRepetidos} mesa(s) con algún rival repetido (no se ha podido evitar)`);

    // Dentro de cada mesa, de más a menos puntos
    mesas.forEach(m => m.sort((a, b) => posicion.get(a.jugador_id) - posicion.get(b.jugador_id)));
    mesas.sort((a, b) => posicion.get(a[0].jugador_id) - posicion.get(b[0].jugador_id));

    return mesas.map((m, i) => construirMesa(m, i, ronda));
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
            const dataJugadores = await torneosDraculaApi.obtenerJugadoresTorneo(torneoId);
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
/**
 * @param {number} torneoId
 * @param {number} ronda
 * @param {Array}  participantes   - inscritos con puntos_victoria y puntos_ronda (los pasa la vista)
 * @param {number} jugadoresPorMesa - 2 (1 vs 1), 3 o 4
 */
export const generarEmparejamientosIndividuales = async (torneoId, ronda, participantes = null, jugadoresPorMesa = 2) => {
    try {
        ronda = Number(ronda);
        const porMesa = [2, 3, 4].includes(Number(jugadoresPorMesa)) ? Number(jugadoresPorMesa) : 2;
        if (!ronda || ronda < 1) {
            throw new Error("Número de ronda no válido.");
        }

        if (ronda === 1) {
            if (porMesa > 2) return await generarMesasIniciales(torneoId, participantes, porMesa);
            return await generarEmparejamientosIniciales(torneoId, participantes);
        }

        // Jugadores con sus puntos. Se parte de los inscritos que pasa la vista (con PV y PR ya calculados),
        // así nadie se queda fuera aunque aún no tenga fila en la clasificación.
        // Si no se pasan, se usa la clasificación del torneo.
        let base = Array.isArray(participantes) && participantes.length > 0 ? participantes : null;
        if (!base) {
            const responseClasificacion = await torneosDraculaApi.obtenerClasificacionIndividual(torneoId);
            const clasificacionData = responseClasificacion?.data || responseClasificacion || [];
            base = Array.isArray(clasificacionData) ? clasificacionData : [];
        }

        if (base.length < 2) {
            throw new Error("Se necesitan al menos 2 jugadores para poder realizar los emparejamientos");
        }

        // ✅ NORMALIZAR CAMPOS (Drácula: PV y después Puntos de Ronda)
        const clasificacion = base.map(j => ({
            ...j,
            jugador_id: Number(j.jugador_id),
            puntos_victoria: Number(j.puntos_victoria_totales ?? j.puntos_victoria) || 0,
            puntos_ronda: Number(j.puntos_ronda_totales ?? j.puntos_ronda) || 0
        }));

        // ✅ Obtener historial de enfrentamientos y BYE anteriores
        let historialSet = new Set();
        let jugadoresConBye = new Set();
        let historialArray = [];

        try {
            const historial = await torneosDraculaApi.obtenerPartidasTorneo(torneoId);
            historialArray = Array.isArray(historial) ? historial : [];

            const { rivales, conBye } = historialDracula(historialArray);
            historialSet = rivales;
            jugadoresConBye = conBye;

        } catch (error) {
            console.warn('⚠️ No se pudo obtener historial:', error.message);
        }

        // Ordenar por puntos (de mayor a menor): Puntos de Ronda y después PV
        const jugadoresOrdenados = [...clasificacion].sort(compararPuntos);

        // 🎲 Mesas de 3 o 4 jugadores
        if (porMesa > 2) {
            return mesasPorPuntos(jugadoresOrdenados, porMesa, historialSet, ronda);
        }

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
                const jugadoresPorMenosPuntos = [...jugadoresSinBye].sort((a, b) => compararPuntos(b, a)); // Menor primero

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
                const todosOrdenadosPorMenos = [...jugadoresOrdenados].sort((a, b) => compararPuntos(b, a));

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
                            (jugador1.puntos_victoria + jugador1.puntos_ronda) - 
                            (candidato.puntos_victoria + candidato.puntos_ronda)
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
                    banda: jugador1Data.banda || '-',
                    puntos_victoria: jugador1Data.puntos_victoria || 0,
                    puntos_ronda: jugador1Data.puntos_ronda || 0
                } : null,
                jugador2: jugador2Data ? {
                    id: jugador2Data.jugador_id,
                    jugador_id: jugador2Data.jugador_id,
                    nombre: jugador2Data.jugador_nombre || jugador2Data.nombre,
                    jugador_nombre: jugador2Data.jugador_nombre || jugador2Data.nombre,
                    apellidos: jugador2Data.jugador_apellidos || jugador2Data.apellidos || '',
                    club: jugador2Data.club || '-',
                    banda: jugador2Data.banda || '-',
                    puntos_victoria: jugador2Data.puntos_victoria || 0,
                    puntos_ronda: jugador2Data.puntos_ronda || 0
                } : null
            };
        });

        return emparejamientosCompletos;
        
    } catch (error) {
        console.error("❌ Error al generar emparejamientos suizos:", error.message || error);
        throw error;
    }
};