import React, { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';

import torneosWarmasterApi from '@/servicios/apiWarmaster';
import { generarEmparejamientosIndividuales } from '../funcionesWarmaster/emparejamientosIndividualesWarmaster';

import ModalRegistroPartidaWarmaster from '../ModalRegistroPartidaWarmaster';
import ModalEdicionEmparejamientos from '@/componente/ModalEdicionEmparejamientos';

import '@/estilos/vistasTorneos/vistaEmparejamientos.css';

function VistaEmparejamientosWarmaster({ torneoId: propTorneoId, esVistaPublica = false }) {
    const { torneoId: paramTorneoId } = useParams();
    const torneoId = propTorneoId || paramTorneoId;

    const [torneo, setTorneo] = useState(null);
    const [jugadores, setJugadores] = useState([]);
    const [emparejamientos, setEmparejamientos] = useState([]);
    const [todasLasPartidas, setTodasLasPartidas] = useState([]);
    const [rondasExpandidas, setRondasExpandidas] = useState({});
    
    const [loading, setLoading] = useState(true);
    const [guardando, setGuardando] = useState(false);
    const [cargandoPartidas, setCargandoPartidas] = useState(false);
    const [error, setError] = useState(null);
    
    const [modalAbierto, setModalAbierto] = useState(false);
    const [partidaSeleccionada, setPartidaSeleccionada] = useState(null);
    const [usuarioActual, setUsuarioActual] = useState(null);
    const [esOrganizador, setEsOrganizador] = useState(false);

    const [modoEdicion, setModoEdicion] = useState(false);
    const [emparejamientoEditando, setEmparejamientoEditando] = useState(null);
    const [modalEdicionAbierto, setModalEdicionAbierto] = useState(false);

    // ── Datos de cada jugador en la previsualización / edición de emparejamientos ──
    // Se buscan en la lista de inscritos (por usuario o por inscripción) y se completan con lo que traiga el emparejamiento
    const infoJugador = (obj, id) => {
        const clave = Number(id ?? obj?.jugador_id ?? obj?.id);
        const inscrito = jugadores.find(j => Number(j.jugador_id) === clave) ||
                         jugadores.find(j => Number(j.id) === clave) || null;
        if (!inscrito && !obj) return null;
        return { ...(obj || {}), ...(inscrito || {}) };
    };
    const nombreJugador = (j) => {
        if (!j) return '';
        const n = [j.jugador_nombre || j.nombre, j.jugador_apellidos || j.apellidos].filter(Boolean).join(' ');
        return j.nombre_alias ? `${n} "${j.nombre_alias}"` : n;
    };
    const valido = (v) => v && v !== '-';
    const FichaPreview = ({ jugador }) => (
        <div className="jugador">
            <div className="nombre">{nombreJugador(jugador)}</div>
            {valido(jugador?.ejercito) && <div className="faccion">⚔️ {jugador.ejercito}</div>}
            {valido(jugador?.bando) && <div className="faccion">🚩 {jugador.bando}</div>}
            {valido(jugador?.club) && <div className="faccion">🏛️ {jugador.club}</div>}
        </div>
    );

    useEffect(() => {
        const token = localStorage.getItem('token');
        if (token) {
            try {
                const payload = JSON.parse(atob(token.split('.')[1]));
                setUsuarioActual({
                    id: payload.userId,
                    nombre: payload.nombre
                });
            } catch (error) {
                console.error('Error al decodificar token:', error);
            }
        }
    }, []);

    // Organizador = creador o coorganizador (es_coorganizador viene del backend)
    useEffect(() => {
        if (!torneo || !usuarioActual?.id) {
            setEsOrganizador(false);
            return;
        }
        setEsOrganizador(
            Number(torneo.created_by) === Number(usuarioActual.id) ||
            Number(torneo.es_coorganizador) === 1
        );
    }, [torneo, usuarioActual]);

    useEffect(() => {
        if (torneoId) {
            cargarDatos();
        }
    }, [torneoId]);

    const cargarDatos = async () => {
        try {
            setLoading(true);
            setError(null);
            
            const responseTorneo = await torneosWarmasterApi.obtenerTorneo(torneoId);
            const dataTorneo = responseTorneo.data?.torneo || responseTorneo.torneo || responseTorneo;
            setTorneo(dataTorneo);
    
            const responseJugadores = await torneosWarmasterApi.obtenerJugadoresTorneo(torneoId);
            const dataJugadores = responseJugadores.data || responseJugadores || [];
            setJugadores(Array.isArray(dataJugadores) ? dataJugadores : []);

            // Una sola carga pública con todas las rondas (la ronda actual se saca de aquí)
            await cargarTodasLasPartidas(dataTorneo.id);
        } catch (err) {
            console.error('Error al cargar datos:', err);
            setError('No se pudieron cargar los datos del torneo');
        } finally {
            setLoading(false);
        }
    };

    const cargarTodasLasPartidas = async (tId = torneoId) => {
        try {
            setCargandoPartidas(true);
            const response = await torneosWarmasterApi.obtenerPartidasTorneo(tId);
            const partidas = response?.data || response || [];
            const partidasArray = Array.isArray(partidas) ? partidas : [];

            setTodasLasPartidas(partidasArray);
        } catch (err) {
            console.error('Error al cargar todas las partidas:', err);
            setTodasLasPartidas([]);
        } finally {
            setCargandoPartidas(false);
        }
    };

    // Ronda actual: la del torneo o, si es mayor, la última que tenga partidas
    // (así un torneo finalizado siempre muestra su última ronda, también sin sesión)
    const ultimaRondaConPartidas = todasLasPartidas.reduce((max, p) => Math.max(max, Number(p.ronda) || 0), 0);
    const rondaActual = Math.max(Number(torneo?.ronda_actual) || 0, ultimaRondaConPartidas);

    // Partidas de la ronda actual (derivadas de todas las partidas)
    const partidasGuardadas = todasLasPartidas.filter(p => Number(p.ronda) === rondaActual);

    // Ronda que se genera/guarda (mínimo la 1)
    const rondaObjetivo = Math.max(rondaActual, 1);
    const rondasMax = Number(torneo?.rondas_max) || 0;

    const partidasPorRonda = () => {
        const grupos = {};
        todasLasPartidas.forEach(partida => {
            if (!grupos[partida.ronda]) {
                grupos[partida.ronda] = [];
            }
            grupos[partida.ronda].push(partida);
        });
        return grupos;
    };

    const toggleRonda = (ronda) => {
        setRondasExpandidas(prev => ({
            ...prev,
            [ronda]: !prev[ronda]
        }));
    };

    const handleGenerarEmparejamientos = async () => {
        try {
            if (torneo?.estado !== 'en_curso') {
                alert('⚠️ El torneo debe estar en estado "En Curso" para generar emparejamientos.\n\nInicia el torneo primero.');
                return;
            }

            if (!torneoId) {
                alert('⚠️ Error: No se encontró el ID del torneo');
                return;
            }

            const minParticipantes = jugadores.length;
            if (minParticipantes < 2) {
                alert(`⚠️ Se necesitan al menos 2 jugadores para generar emparejamientos`);
                return;
            }

            const responseClasificacion = await torneosWarmasterApi.obtenerClasificacionIndividual(torneoId);
            const clasificacion = responseClasificacion.data || responseClasificacion || [];

            const listaClasificacion = Array.isArray(clasificacion) ? clasificacion : [];
            const participantes = jugadores.map(j => {
                // clasificacion.jugador_id = usuarios.id = jugadores.jugador_id
                const stats = listaClasificacion.find(c => Number(c.jugador_id) === Number(j.jugador_id));
                return {
                    ...j,
                    puntos_victoria: Number(stats?.puntos_victoria_totales) || 0,
                    puntos_masacre: Number(stats?.puntos_masacre_totales) || 0,
                };
            });

            const nuevosEmparejamientos = await generarEmparejamientosIndividuales(
                torneoId,
                rondaObjetivo,
                participantes
            );
            
            const lista = Array.isArray(nuevosEmparejamientos) ? nuevosEmparejamientos : [];
            setEmparejamientos(lista);
            setModoEdicion(false);

            const mismosClub = lista.filter(mismoClub).length;
            alert(
                `✅ ${lista.length} emparejamientos generados correctamente` +
                (mismosClub > 0 ? `\n\n⚠️ ${mismosClub} mesa(s) con jugadores del mismo club. Puedes cambiarlas en "Editar Emparejamientos".` : '')
            );
            
        } catch (error) {
            console.error('❌ Error al generar emparejamientos:', error);
            alert(`Error al generar emparejamientos: ${error.message}`);
            setEmparejamientos([]);
        }
    };

    const guardarResultados = async () => {
        try {
            setGuardando(true);
            setError(null);

            if (!emparejamientos || emparejamientos.length === 0) {
                alert('⚠️ Primero debes generar los emparejamientos');
                return;
            }
      
            const nombreEscenario = torneo[`partida_ronda_${rondaObjetivo}`];
            
            if (!nombreEscenario) {
                alert(`⚠️ No se encontró el escenario configurado para la Ronda ${rondaObjetivo}`);
                return;
            }

            const confirmar = window.confirm(
                `¿Guardar ${emparejamientos.length} emparejamientos para la Ronda ${rondaObjetivo}?\n\n` +
                `Escenario: ${nombreEscenario}`
            );
            
            if (!confirmar) return;

            const todasLasPartidas = [];
            let mesaCounter = 1;

            emparejamientos.forEach((emp) => {
                if (emp.partidas && Array.isArray(emp.partidas)) {
                    emp.partidas.forEach((partida) => {
                        todasLasPartidas.push({
                            mesa: mesaCounter++,
                            jugador1_id: partida.jugador1_id,
                            jugador2_id: partida.jugador2_id,
                            es_bye: partida.es_bye || 0,
                            nombre_partida: nombreEscenario,
                            ronda: rondaObjetivo,
                        });
                    });
                } else {
                    todasLasPartidas.push({
                        mesa: mesaCounter++,
                        jugador1_id: emp.jugador1_id,
                        jugador2_id: emp.jugador2_id,
                        es_bye: emp.es_bye || 0,
                        nombre_partida: nombreEscenario,
                        ronda: rondaObjetivo,
                    });
                }
            });

            const errores = [];
            todasLasPartidas.forEach((partida, index) => {
                if (!partida.jugador1_id) {
                    errores.push(`Mesa ${partida.mesa}: jugador 1 sin ID (partida ${index + 1})`);
                }
            });

            if (errores.length > 0) {
                console.error('Errores de validación:', errores);
                console.error('Partidas con error:', todasLasPartidas);
                alert('Error: Faltan IDs:\n' + errores.join('\n'));
                return;
            }

            await torneosWarmasterApi.guardarEmparejamientosIndividuales(
                torneo.id,
                todasLasPartidas,
                rondaObjetivo
            );

            alert(`✅ ${emparejamientos.length} partidas creadas para la Ronda ${rondaObjetivo}\nEscenario: ${nombreEscenario}`);

            setEmparejamientos([]);
            setModoEdicion(false);

            // El backend actualiza ronda_actual al guardar → recargar torneo y partidas
            await cargarDatos();
        
        } catch (err) {
            console.error('❌ Error completo al guardar:', err);
            setError(err.message || 'No se pudieron guardar los emparejamientos');
            alert(`❌ Error: ${err.message}`);
        } finally {
            setGuardando(false);
        }
    };

    const generarSiguienteRonda = async () => {
        try {
            if (!todasLasPartidasCompletas()) {
                alert('⚠️ Debes completar todas las partidas de la ronda actual antes de generar la siguiente ronda');
                return;
            }

            // La clasificación solo cuenta partidas confirmadas: sin esto la siguiente ronda se empareja mal
            const sinConfirmar = partidasGuardadas.filter(p => !Number(p.resultado_confirmado));
            if (sinConfirmar.length > 0) {
                alert(
                    `⚠️ Hay ${sinConfirmar.length} partida(s) sin confirmar. ` +
                    `Confírmalas todas (también los BYE) antes de generar la siguiente ronda.\n\n` +
                    sinConfirmar.map(p => `• Mesa ${p.mesa ?? '-'}`).join('\n')
                );
                return;
            }

            if (rondaActual >= rondasMax) {
                alert('⚠️ Ya se han jugado todas las rondas del torneo');
                return;
            }

            const confirmar = window.confirm(
                `¿Generar emparejamientos para la Ronda ${rondaActual + 1}?\n\n` +
                `Se calcularán los emparejamientos basados en los resultados actuales.`
            );

            if (!confirmar) return;

            await torneosWarmasterApi.actualizarTorneo(torneo.id, {
                ronda_actual: rondaActual + 1
            });

            await cargarDatos();

        } catch (err) {
            console.error('Error:', err);
            alert(`❌ Error al generar siguiente ronda: ${err.message}`);
        }
    };

    const todasLasPartidasCompletas = () => {
        if (partidasGuardadas.length === 0) return false;
        
        return partidasGuardadas.every(partida => 
            partida.resultado_pw && 
            partida.resultado_pw !== 'pendiente' &&
            partida.resultado_pw !== null
        );
    };

    const todasLasPartidasConfirmadas = () =>
        partidasGuardadas.length > 0 && partidasGuardadas.every(p => !!Number(p.resultado_confirmado));

    // Datos del jugador (club, ejército) a partir de la lista de inscritos
    const datosJugador = (jugadorId) =>
        jugadores.find(j => Number(j.jugador_id) === Number(jugadorId)) || null;

    // En la previsualización: ¿los dos jugadores son del mismo club?
    const mismoClub = (emp) => {
        if (!emp || Number(emp.es_bye) || !emp.jugador2_id) return false;
        const c1 = (emp.jugador1?.club || datosJugador(emp.jugador1_id)?.club || '').trim().toLowerCase();
        const c2 = (emp.jugador2?.club || datosJugador(emp.jugador2_id)?.club || '').trim().toLowerCase();
        return !!c1 && c1 === c2;
    };

    // Confirmar de una vez todas las partidas con resultado (y los BYE) de la ronda actual
    const confirmarTodasLasPartidas = async () => {
        const porConfirmar = partidasGuardadas.filter(p => !Number(p.resultado_confirmado) && tieneDatos(p));
        const sinResultado = partidasGuardadas.filter(p => !Number(p.resultado_confirmado) && !tieneDatos(p));

        if (porConfirmar.length === 0) {
            alert(sinResultado.length > 0
                ? `⚠️ No hay partidas para confirmar: ${sinResultado.length} mesa(s) aún sin resultado.`
                : '✅ Todas las partidas ya están confirmadas');
            return;
        }

        if (!window.confirm(
            `¿Confirmar ${porConfirmar.length} partida(s) de la Ronda ${rondaActual}?\n\n` +
            `Los puntos se sumarán a la clasificación.` +
            (sinResultado.length > 0 ? `\n\n⚠️ ${sinResultado.length} mesa(s) sin resultado se quedarán pendientes.` : '')
        )) return;

        try {
            setGuardando(true);
            const resultados = await Promise.allSettled(
                porConfirmar.map(p => torneosWarmasterApi.confirmarResultado(torneo.id, p.id, true))
            );
            const fallidas = porConfirmar.filter((_, i) => resultados[i].status === 'rejected');
            await cargarTodasLasPartidas();
            alert(fallidas.length === 0
                ? `✅ ${porConfirmar.length} partida(s) confirmadas`
                : `⚠️ ${porConfirmar.length - fallidas.length} confirmadas, ${fallidas.length} con error:\n` +
                  fallidas.map(p => `• Mesa ${p.mesa ?? '-'}`).join('\n'));
        } catch (err) {
            alert(`❌ Error: ${err.message}`);
        } finally {
            setGuardando(false);
        }
    };

    // Eliminar los emparejamientos de la ronda actual (solo si no hay nada confirmado)
    const eliminarRondaActual = async () => {
        if (partidasGuardadas.some(p => Number(p.resultado_confirmado))) {
            alert('⚠️ Hay partidas confirmadas en esta ronda. Desconfírmalas antes de eliminar la ronda.');
            return;
        }
        if (!window.confirm(`⚠️ ¿Eliminar los ${partidasGuardadas.length} emparejamientos de la Ronda ${rondaActual}?\n\nSe perderán los resultados introducidos.`)) return;

        try {
            setGuardando(true);
            const resultados = await Promise.allSettled(
                partidasGuardadas.map(p => torneosWarmasterApi.eliminarPartida(p.id, torneo.id))
            );
            const fallidas = resultados.filter(r => r.status === 'rejected').length;
            await cargarDatos();
            alert(fallidas === 0 ? `✅ Ronda ${rondaActual} eliminada` : `⚠️ ${fallidas} partida(s) no se pudieron eliminar`);
        } catch (err) {
            alert(`❌ Error: ${err.message}`);
        } finally {
            setGuardando(false);
        }
    };

    const puedeEditarPartidas = () => {
        return torneo?.estado === 'en_curso';
    };

    const esBye = (partida) => {
        return !partida.jugador2_nombre || !partida.jugador2_id || partida.es_bye;
    };

    const tieneDatos = (partida) => {
        if (esBye(partida)) {
            return true;
        }
        
        return (partida.puntos_masacre_j1 > 0 || partida.puntos_masacre_j2 > 0) &&
               partida.resultado_pw && 
               partida.resultado_pw !== 'pendiente';
    };


    // ¿El usuario conectado juega esta partida?
    // (jugadorN_usuario_id = id de usuario; jugadorN_id = id de inscripción)
    const esJugadorDeLaPartida = (partida) => {
        if (!usuarioActual?.id || !partida) return false;
        const yo = Number(usuarioActual.id);
        const inscritos = [
            ...(jugadores || [])
        ];
        return [1, 2, 3, 4].some(n => {
            const usuario = partida[`jugador${n}_usuario_id`];
            if (usuario !== null && usuario !== undefined) return Number(usuario) === yo;
            const inscripcion = partida[`jugador${n}_id`];
            if (inscripcion === null || inscripcion === undefined) return false;
            const inscrito = inscritos.find(j => Number(j.id) === Number(inscripcion));
            return !!inscrito && Number(inscrito.jugador_id) === yo;
        });
    };

    const puedeEditarEstaPartida = (partida) => {
        if (Number(partida.resultado_confirmado)) {
            return false;
        }
        
        if (esBye(partida)) {
            return false;
        }

        // Solo los jugadores de la partida (o un organizador)
        if (!esOrganizador && !esJugadorDeLaPartida(partida)) {
            return false;
        }
        
        return puedeEditarPartidas();
    };

    const abrirModalPartida = (partida) => {
        if (!puedeEditarPartidas()) {
            alert('⚠️ El torneo debe estar "En Curso" para poder introducir resultados.\n\nCambia el estado del torneo primero.');
            return;
        }

        if (!esOrganizador && !esJugadorDeLaPartida(partida)) {
            alert('⚠️ Solo los jugadores de esta partida pueden introducir el resultado.');
            return;
        }

        setPartidaSeleccionada(partida);
        setModalAbierto(true);
    };

    const confirmarPartida = async (partidaId, confirmar) => {
        try {
            await torneosWarmasterApi.confirmarResultado(torneo.id, partidaId, confirmar);
        
            alert(confirmar 
                ? '✅ Resultado confirmado. Los puntos se han sumado a las clasificaciones.' 
                : '⚠️ Resultado desconfirmado. Los puntos se han restado de las clasificaciones.'
            );
            
            await cargarTodasLasPartidas();
            
        } catch (error) {
            console.error('Error al confirmar resultado:', error);
            alert(`❌ Error: ${error.message}`);
        }
    };

    const renderPartidaIndividual = (partida, index, esRondaActual) => {
        const estaConfirmado = !!Number(partida.resultado_confirmado);
        const puedeEditar = esRondaActual && puedeEditarEstaPartida(partida) && !esBye(partida);

        return (
            <div 
                key={partida.id} 
                className={`emparejamiento-card ${puedeEditar ? 'editable' : ''}`}
                onClick={() => puedeEditar && abrirModalPartida(partida)}
                style={{
                    border: `2px solid ${estaConfirmado ? '#4caf50' : (tieneDatos(partida) ? '#2196f3' : '#ff9800')}`,
                    background: estaConfirmado ? '#e8f5e9' : (tieneDatos(partida) ? '#e3f2fd' : '#fff'),
                    cursor: puedeEditar ? 'pointer' : 'default'
                }}
            >
                {puedeEditar && (
                    <div className="etiqueta-editar">
                        👆 Click para editar
                    </div>
                )}

                {!esVistaPublica && esOrganizador && esRondaActual && (
                    <button
                        className={`boton-confirmar ${estaConfirmado ? 'confirmado' : (tieneDatos(partida) ? 'por-confirmar' : 'pendiente')}`}
                        onClick={(e) => {
                            e.stopPropagation();
                            if (window.confirm(
                                estaConfirmado 
                                    ? '¿Desconfirmar este resultado?\n\nLos puntos se restarán de la clasificación.'
                                    : (esBye(partida) 
                                        ? `⭐ ¿Confirmar este BYE?\n\nSe sumarán ${Number(partida.puntos_victoria_j1) || 0} PV y ${Number(partida.puntos_masacre_j1) || 0} PM a la clasificación.`
                                        : '¿Confirmar este resultado?\n\nLos puntos se sumarán a la clasificación.')
                            )) {
                                confirmarPartida(partida.id, !estaConfirmado);
                            }
                        }}
                    >
                        {estaConfirmado ? '✅ CONFIRMADO' : (tieneDatos(partida) ? '🔵 POR CONFIRMAR' : '⏳ PENDIENTE')}
                    </button>
                )}

                <div className={`mesa-numero ${estaConfirmado ? 'confirmado' : (tieneDatos(partida) ? 'por-confirmar' : 'pendiente')} ${esOrganizador && esRondaActual ? 'con-margen' : ''}`}>
                    Mesa {partida.mesa || index + 1}
                    {esBye(partida) ? ' ⭐ BYE' : ''}
                    {esJugadorDeLaPartida(partida) && <span style={{ marginLeft: '0.5rem' }}>⭐ Tu partida</span>}
                    {partida.nombre_partida && (
                        <div className="escenario-partida">
                            📋 {partida.nombre_partida}
                        </div>
                    )}
                </div>

                <div className="enfrentamiento">
                    <div className="jugador">
                        <div className="nombre">
                            {partida.jugador1_nombre}
                            {(partida.jugador1_alias || partida.jugador1?.nombre_alias) && ` "${partida.jugador1_alias || partida.jugador1.nombre_alias}"`}
                        </div>
                        {partida.jugador1?.ejercito && (
                            <div className="faccion">⚔️ {partida.jugador1.ejercito}</div>
                        )}
                        <div className="stats">
                            PV: {parseFloat(partida.puntos_victoria_j1 || 0).toFixed(1)} | 
                            PM: {parseFloat(partida.puntos_masacre_j1 || 0).toFixed(1)}
                        </div>
                    </div>

                    <div className="vs">VS</div>

                    {partida.jugador2_nombre ? (
                        <div className="jugador">
                            <div className="nombre">
                                {partida.jugador2_nombre}
                                {(partida.jugador2_alias || partida.jugador2?.nombre_alias) && ` "${partida.jugador2_alias || partida.jugador2.nombre_alias}"`}
                            </div>
                            {partida.jugador2?.ejercito && (
                                <div className="faccion">⚔️ {partida.jugador2.ejercito}</div>
                            )}
                            <div className="stats">
                                PV: {parseFloat(partida.puntos_victoria_j2 || 0).toFixed(1)} | 
                                PM: {parseFloat(partida.puntos_masacre_j2 || 0).toFixed(1)}
                            </div>
                        </div>
                    ) : (
                        <div className="jugador bye">
                            <div>⭐ BYE</div>
                            <div>Victoria automática</div>
                            <div>{Number(partida.puntos_victoria_j1) || 0} PV | {Number(partida.puntos_masacre_j1) || 0} PM</div>
                        </div>
                    )}
                </div>
            </div>
        );
    };

    const eliminarEmparejamiento = (index) => {
        if (window.confirm('¿Eliminar este emparejamiento?')) {
            const nuevosEmp = emparejamientos
                .filter((_, i) => i !== index)
                .map((emp, i) => ({ ...emp, mesa: i + 1 }));
            setEmparejamientos(nuevosEmp);
            alert('✅ Emparejamiento eliminado');
        }
    };

    const abrirEdicion = (emparejamiento, index) => {
        setEmparejamientoEditando({ ...emparejamiento, index });
        setModalEdicionAbierto(true);
    };

    const guardarEdicion = (nuevosDatos) => {
    const nuevosEmp = [...emparejamientos];

    // Buscar los objetos jugador completos para que la preview muestre los nombres
        const jugador1 = jugadores.find(j => Number(j.jugador_id) === Number(nuevosDatos.jugador1_id));
        const jugador2 = nuevosDatos.jugador2_id
            ? jugadores.find(j => Number(j.jugador_id) === Number(nuevosDatos.jugador2_id))
            : null;

        nuevosEmp[emparejamientoEditando.index] = {
            ...nuevosEmp[emparejamientoEditando.index],
            ...nuevosDatos,
            jugador1: jugador1 ?? nuevosEmp[emparejamientoEditando.index].jugador1,
            jugador2: jugador2 ?? null,
            jugador1_id: nuevosDatos.jugador1_id,
            jugador2_id: nuevosDatos.jugador2_id || null,
            es_bye: nuevosDatos.jugador2_id ? 0 : 1,
        };

        setEmparejamientos(nuevosEmp);
        setModalEdicionAbierto(false);
        setEmparejamientoEditando(null);
        alert('✅ Emparejamiento actualizado');
    };

    const renderPartidas = (partidas, esRondaActual = false) => {
        return partidas.map((partida, index) => 
            renderPartidaIndividual(partida, index, esRondaActual)
        );
    };

    if (loading) {
        return (
            <div className="vista-emparejamientos">
                <div className="loading-message">
                    ⏳ Cargando emparejamientos...
                </div>
            </div>
        );
    }

    if (error && !torneo) {
        return (
            <div className="vista-emparejamientos">
                <div className="error-message">
                    ⚠️ {error}
                    <button onClick={cargarDatos} className="btn-secondary">
                        🔄 Reintentar
                    </button>
                </div>
            </div>
        );
    }

    const grupos = partidasPorRonda();
    const rondasAnteriores = Object.keys(grupos).filter(r => parseInt(r) < rondaActual).sort((a, b) => b - a);
    const minParticipantes = jugadores.length;

    return (
        <div className="vista-emparejamientos">
            <div className="section-header">
                <div>
                    <div>
                        <h2>🎲 Emparejamientos</h2>
                        <p>Ronda {rondaObjetivo} de {torneo.rondas_max}</p>
                        
                        {(torneo.estado === 'en_curso' || torneo.estado === 'finalizado') && (
                            <>
                                {torneo[`partida_ronda_${rondaActual}`] && (
                                    <p>📋 {torneo[`partida_ronda_${rondaActual}`]}</p>
                                )}
                            </>
                        )}

                        {torneo.estado === 'pendiente' && (
                            <p>⏳ Los escenarios se mostrarán cuando el torneo esté en curso</p>
                        )}
                    </div>
                    
                    {!esVistaPublica && esOrganizador && (
                        <div className="botones-grupo">
                            <button 
                                onClick={handleGenerarEmparejamientos}
                                className="btn-primary"
                                disabled={minParticipantes < 2 || guardando || partidasGuardadas.length > 0 || modoEdicion || torneo.estado !== 'en_curso'}
                            >
                                🎲 Generar Ronda
                            </button>

                            {emparejamientos.length > 0 && partidasGuardadas.length === 0 && (
                                <>
                                    {!modoEdicion ? (
                                        <>
                                            <button
                                                onClick={() => setModoEdicion(true)}
                                                className="btn-warning"
                                            >
                                                ✏️ Editar Emparejamientos
                                            </button>
                                            <button 
                                                onClick={guardarResultados}
                                                className="btn-success"
                                                disabled={guardando}
                                            >
                                                {guardando ? '⏳ Guardando...' : '💾 Guardar en BD'}
                                            </button>
                                        </>
                                    ) : (
                                        <button
                                            onClick={() => {
                                                setModoEdicion(false);
                                                alert('✅ Modo edición desactivado. Ahora puedes guardar.');
                                            }}
                                            className="btn-success"
                                        >
                                            ✅ Finalizar Edición
                                        </button>
                                    )}
                                </>
                            )}

                            {esOrganizador && partidasGuardadas.length > 0 && todasLasPartidasCompletas() && rondaActual < rondasMax && torneo.estado === 'en_curso' && (
                                <button 
                                    onClick={generarSiguienteRonda}
                                    className="btn-warning"
                                    title={todasLasPartidasConfirmadas() ? '' : 'Confirma todos los resultados primero'}
                                >
                                    ⏭️ Generar Ronda {rondaActual + 1}
                                </button>
                            )}

                            {partidasGuardadas.length > 0 && torneo.estado === 'en_curso' && !todasLasPartidasConfirmadas() && (
                                <button
                                    onClick={confirmarTodasLasPartidas}
                                    className="btn-success"
                                    disabled={guardando}
                                >
                                    {guardando ? '⏳ Confirmando...' : '✅ Confirmar Todas'}
                                </button>
                            )}

                            {partidasGuardadas.length > 0 && torneo.estado === 'en_curso' && (
                                <button
                                    onClick={eliminarRondaActual}
                                    className="btn-danger"
                                    disabled={guardando}
                                    title="Eliminar los emparejamientos de la ronda actual"
                                >
                                    🗑️ Eliminar Ronda
                                </button>
                            )}
                        </div>
                    )}
                </div>
            </div>

            {torneo.estado === 'pendiente' && (
                <div className="alerta-estado">
                    <p>⚠️ El torneo debe estar en estado "En Curso" para generar emparejamientos</p>
                </div>
            )}

            {partidasGuardadas.length > 0 && !puedeEditarPartidas() && (
                <div className="alerta-estado">
                    <p>⚠️ El torneo debe estar en estado "En Curso" para introducir resultados</p>
                </div>
            )}

            {partidasGuardadas.length > 0 && (
                <div className={`info-partidas ${todasLasPartidasCompletas() ? 'completadas' : 'pendientes'}`}>
                    <p>
                        {todasLasPartidasCompletas() ? (
                            <>✅ Todas las partidas completadas ({partidasGuardadas.length}/{partidasGuardadas.length})</>
                        ) : (
                            <>⏳ Partidas completadas: {partidasGuardadas.filter(p => p.resultado_pw && p.resultado_pw !== 'pendiente').length}/{partidasGuardadas.length}</>
                        )}
                    </p>
                    <p>
                        🔒 Confirmadas: {partidasGuardadas.filter(p => Number(p.resultado_confirmado)).length}/{partidasGuardadas.length}
                    </p>
                    {!todasLasPartidasCompletas() && puedeEditarPartidas() && (
                        <p>Haz clic en cualquier partida para registrar sus resultados</p>
                    )}
                </div>
            )}

            {error && (
                <div className="error-message">
                    <p>❌ {error}</p>
                </div>
            )}

            {cargandoPartidas && (
                <div className="loading-message">
                    ⏳ Cargando partidas...
                </div>
            )}

            {minParticipantes < 2 ? (
                <div className="empty-message">
                    <p>⚠️ Se necesitan al menos 2 jugadores para generar emparejamientos</p>
                </div>
            ) : (
                <>
                    {partidasGuardadas.length === 0 && emparejamientos.length === 0 ? (
                        <div className="empty-message">
                            <p>
                                {esVistaPublica
                                    ? `Los emparejamientos de la ronda ${rondaObjetivo} aún no están publicados`
                                    : `Haz clic en "Generar Emparejamientos" para crear los enfrentamientos de la ronda ${rondaObjetivo}`}
                            </p>
                        </div>
                    ) : (
                        <>
                            {emparejamientos.length > 0 && partidasGuardadas.length === 0 && (
                                <div className="info-box">
                                    <p>
                                        ℹ️ <strong>{emparejamientos.length} emparejamientos generados.</strong>
                                        {modoEdicion
                                            ? ' Modo edición activo: usa ✏️ para cambiar rivales y 🗑️ para eliminar mesas.'
                                            : ' Haz clic en "Guardar en BD" para crear las partidas en la base de datos.'}
                                    </p>
                                </div>
                            )}

                            <div className="emparejamientos-grid">
                                {partidasGuardadas.length > 0 ? (
                                    renderPartidas(partidasGuardadas, true)
                                ) : (
                                    emparejamientos.map((emp, index) => {
                                        const esByePreview = !!Number(emp.es_bye) || !emp.jugador2_id;
                                        const j1 = infoJugador(emp.jugador1, emp.jugador1_id);
                                        const j2 = esByePreview ? null : infoJugador(emp.jugador2, emp.jugador2_id);
                                        const avisoClub = mismoClub(emp);

                                        return (
                                            <div
                                                key={index}
                                                className="emparejamiento-card"
                                                style={avisoClub ? { border: '2px solid #f59e0b', background: '#fffbeb' } : undefined}
                                            >
                                                {modoEdicion && (
                                                    <div className="botones-edicion">
                                                        <button
                                                            onClick={() => abrirEdicion(emp, index)}
                                                            className="btn-editar-small"
                                                            title="Editar emparejamiento"
                                                        >
                                                            ✏️
                                                        </button>
                                                        <button
                                                            onClick={() => eliminarEmparejamiento(index)}
                                                            className="btn-eliminar-small"
                                                            title="Eliminar emparejamiento"
                                                        >
                                                            🗑️
                                                        </button>
                                                    </div>
                                                )}
                                                <div className="mesa-numero preview">
                                                    Mesa {emp.mesa || index + 1}
                                                    {esByePreview && ' ⭐ BYE'}
                                                </div>
                                                {avisoClub && (
                                                    <div style={{ color: '#b45309', fontWeight: 600, fontSize: '0.85rem', margin: '0.25rem 0' }}>
                                                        ⚠️ Mismo club
                                                    </div>
                                                )}
                                                <div className="enfrentamiento">
                                                    <FichaPreview jugador={j1} />
                                                    <div className="vs">VS</div>
                                                    {esByePreview ? (
                                                        <div className="jugador bye"><div>⭐ BYE</div><div>Victoria automática</div></div>
                                                    ) : (
                                                        <FichaPreview jugador={j2} />
                                                    )}
                                                </div>
                                            </div>
                                        );
                                    })
                                )}
                            </div>
                        </>
                    )}

                    {rondasAnteriores.length > 0 && (
                        <div className="rondas-anteriores">
                            <h3>📜 Rondas Anteriores</h3>
                            
                            {rondasAnteriores.map(ronda => {
                                const partidasRonda = grupos[ronda] || [];
                                const expandida = rondasExpandidas[ronda];
                                
                                return (
                                    <div key={ronda} className="acordeon-ronda">
                                        <div 
                                            className="acordeon-header"
                                            onClick={() => toggleRonda(ronda)}
                                        >
                                            <div className="titulo">
                                                <strong>Ronda {ronda}</strong>
                                                <span>{partidasRonda.length} partidas</span>
                                            </div>
                                            <div className="icono">
                                                {expandida ? '▼' : '▶'}
                                            </div>
                                        </div>
                                        
                                        {expandida && (
                                            <div className="acordeon-body">
                                                <div className="emparejamientos-grid">
                                                    {renderPartidas(partidasRonda, false)}
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </>
            )}

            {modalAbierto && partidaSeleccionada && (
                <ModalRegistroPartidaWarmaster
                    partida={partidaSeleccionada}
                    esOrganizador={esOrganizador}
                    onClose={() => {
                        setModalAbierto(false);
                        setPartidaSeleccionada(null);
                    }}
                    onGuardar={() => {
                        cargarTodasLasPartidas();
                        setModalAbierto(false);
                        setPartidaSeleccionada(null);
                    }}
                />
            )}
            {modalEdicionAbierto && emparejamientoEditando && (
                <ModalEdicionEmparejamientos
                    emparejamiento={emparejamientoEditando}
                    jugadores={jugadores}
                    equipos={[]}
                    esTorneoEquipos={false}
                    campoIdJugador="jugador_id"
                    onClose={() => {
                        setModalEdicionAbierto(false);
                        setEmparejamientoEditando(null);
                    }}
                    onGuardar={guardarEdicion}
                />
            )}
        </div>
    );
}

export default VistaEmparejamientosWarmaster;