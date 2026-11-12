import React, { useState } from 'react';
import torneosDraculaApi from '@/servicios/apiDracula';
import '@/estilos/modalPartidas.css';

// ─────────────────────────────────────────────────────────────────────────────
// PUNTUACIÓN DRÁCULA (igual que en el backend)
//   PR por resultado: más PV de la mesa → 5 · empate en cabeza → 2 · perder → 1
//   PR por condiciones de victoria:
// ─────────────────────────────────────────────────────────────────────────────
const CONDICIONES_VICTORIA = [
    { id: 'tesorero',   label: 'Tesorero',          descripcion: 'Por conseguir más de 15 puntos de victoria durante la partida', tipo: 'auto',   puntos: 1 },
    { id: 'asesino',    label: 'Asesino',           descripcion: 'Por dejar KO a la última miniatura de la banda rival',          tipo: 'check',  puntos: 1 },
    { id: 'agenda',     label: 'Agenda',            descripcion: 'Por cumplir la agenda',                                         tipo: 'check',  puntos: 1 },
    { id: 'lideres',    label: 'Mata Líderes',      descripcion: 'Por matar al líder de una banda rival (+1 por cada líder)',      tipo: 'numero', puntos: 1 },
    { id: 'especiales', label: 'Especiales',        descripcion: 'Por logros especiales de cada escenario (puntos variables)',   tipo: 'numero', puntos: 1 },
    { id: 'secundaria', label: 'Misión secundaria', descripcion: 'Por cumplir la misión secundaria (puntos variables)',          tipo: 'numero', puntos: 1 },
    { id: 'el_mejor',   label: 'El mejor',          descripcion: 'Por jugar la última partida en la primera mesa',               tipo: 'check',  puntos: 3 },
    { id: 'pintado',    label: 'Pintado',           descripcion: 'Por tener las miniaturas más valiosas pintadas',               tipo: 'check',  puntos: 2 },
];

const PR_RESULTADO = { gana: 5, empata: 2, pierde: 1 };
const PR_BYE = 5;

const entero = (v) => Math.max(0, parseInt(v, 10) || 0);

const condicionesVacias = () => ({
    tesorero: false, asesino: false, agenda: false, lideres: 0,
    especiales: 0, secundaria: 0, el_mejor: false, pintado: false,
});

const puntosCondiciones = (c) =>
    (c.tesorero ? 1 : 0) + (c.asesino ? 1 : 0) + (c.agenda ? 1 : 0) +
    entero(c.lideres) + entero(c.especiales) + entero(c.secundaria) +
    (c.el_mejor ? 3 : 0) + (c.pintado ? 2 : 0);

// Jugadores de la mesa: usa la lista "jugadores" del backend o, si no está, jugador1..4
const jugadoresDeLaPartida = (partida) => {
    if (Array.isArray(partida.jugadores) && partida.jugadores.length > 0) {
        return partida.jugadores.map(j => ({
            posicion: j.posicion,
            nombre: [j.nombre, j.apellidos].filter(Boolean).join(' '),
            alias: j.alias,
            banda: j.banda,
            puntos_victoria: j.puntos_victoria,
            puntos_ronda: j.puntos_ronda,
            objetivos: j.objetivos_cumplidos,
        }));
    }
    return [1, 2, 3, 4]
        .filter(n => partida[`jugador${n}_nombre`])
        .map(n => ({
            posicion: n,
            nombre: partida[`jugador${n}_nombre`],
            alias: partida[`jugador${n}_alias`],
            banda: partida[`jugador${n}_banda`] || partida[`jugador${n}`]?.banda,
            puntos_victoria: partida[`puntos_victoria_j${n}`],
            puntos_ronda: partida[`puntos_ronda_j${n}`],
            objetivos: partida[`objetivos_cumplidos_j${n}`],
        }));
};

const nombreConAlias = (j) => (j.alias ? `${j.nombre} "${j.alias}"` : j.nombre);

function ModalRegistroPartidaDracula({ partida, onClose, onGuardar, esOrganizador = false }) {
    const resultadoConfirmado = !!Number(partida.resultado_confirmado);
    const jugadores = jugadoresDeLaPartida(partida);
    const esBye = jugadores.length < 2 || !!Number(partida.es_bye);

    const [pv, setPv] = useState(() =>
        Object.fromEntries(jugadores.map(j => [j.posicion, Number(j.puntos_victoria) || 0]))
    );
    const [condiciones, setCondiciones] = useState(() =>
        Object.fromEntries(jugadores.map(j => [j.posicion, condicionesVacias()]))
    );

    const [guardando, setGuardando] = useState(false);
    const [confirmando, setConfirmando] = useState(false);
    const [error, setError] = useState(null);

    const cambiarPv = (n, valor) => {
        const v = entero(valor);
        setPv(prev => ({ ...prev, [n]: v }));
        // Tesorero: automático con más de 15 PV
        setCondiciones(prev => ({ ...prev, [n]: { ...prev[n], tesorero: v > 15 } }));
    };

    const cambiarCondicion = (n, id, valor) => {
        setCondiciones(prev => ({ ...prev, [n]: { ...prev[n], [id]: valor } }));
    };

    // ── Cálculo de la mesa ──
    const posiciones = jugadores.map(j => j.posicion);
    const maxPv = Math.max(...posiciones.map(n => pv[n] || 0));
    const enCabeza = posiciones.filter(n => (pv[n] || 0) === maxPv);

    const resultadoDe = (n) => {
        if (!enCabeza.includes(n)) return 'pierde';
        return enCabeza.length === 1 ? 'gana' : 'empata';
    };
    const prDe = (n) => PR_RESULTADO[resultadoDe(n)] + puntosCondiciones(condiciones[n] || condicionesVacias());

    const textoResultado = () => {
        if (enCabeza.length === 1) {
            const g = jugadores.find(j => j.posicion === enCabeza[0]);
            return `🏆 Más PV: ${g?.nombre} (${maxPv} PV)`;
        }
        return `🤝 Empate en cabeza a ${maxPv} PV (${enCabeza.length} jugadores)`;
    };

    const handleGuardar = async () => {
        try {
            setGuardando(true);
            setError(null);

            if (posiciones.every(n => !pv[n])) {
                throw new Error('Introduce los Puntos de Victoria de la partida.');
            }

            const datos = {};
            posiciones.forEach(n => {
                datos[`puntos_victoria_j${n}`] = pv[n] || 0;
                datos[`condiciones_j${n}`] = condiciones[n];
            });

            await torneosDraculaApi.registrarPartida(partida.torneo_id, partida.id, datos);

            const resumen = jugadores.map(j => `• ${j.nombre}: ${pv[j.posicion] || 0} PV → ${prDe(j.posicion)} PR`).join('\n');
            alert(`✅ Resultado guardado correctamente\n\n⚠️ Pendiente de confirmación del organizador\n\n${textoResultado()}\n\n${resumen}`);

            if (onGuardar) onGuardar();
            onClose();
        } catch (err) {
            console.error('❌ Error:', err);
            setError(err.message || 'Error al guardar resultado');
            alert(`❌ Error: ${err.message || 'Error al guardar resultado'}`);
        } finally {
            setGuardando(false);
        }
    };

    const handleConfirmar = async (confirmar) => {
        try {
            setConfirmando(true);
            const mensaje = confirmar
                ? '¿Confirmar este resultado definitivamente?\n\nLos puntos se sumarán a la clasificación.'
                : '¿Desconfirmar este resultado?\n\nLos puntos se restarán de la clasificación.';
            if (!window.confirm(mensaje)) return;

            await torneosDraculaApi.confirmarResultado(partida.torneo_id, partida.id, confirmar);
            alert(confirmar ? '✅ Resultado confirmado' : '⚠️ Resultado desconfirmado');
            if (onGuardar) onGuardar();
            onClose();
        } catch (err) {
            console.error('❌ Error:', err);
            alert(`❌ Error: ${err.message}`);
        } finally {
            setConfirmando(false);
        }
    };

    // ─── BYE ───────────────────────────────────────────────────────────────────
    if (esBye) {
        return (
            <div className="modal-overlay" onClick={onClose}>
                <div className="modal-content" onClick={(e) => e.stopPropagation()}>
                    <div className={`modal-header ${resultadoConfirmado ? 'confirmado' : ''}`}>
                        <h3>{resultadoConfirmado ? '✅' : '⚠️'} Partida BYE - Mesa {partida.mesa}</h3>
                        <button className="btn-close" onClick={onClose}>✕</button>
                    </div>
                    <div className="modal-body">
                        <div className={resultadoConfirmado ? 'alerta-confirmado' : 'alerta-pendiente'}>
                            <p>{resultadoConfirmado
                                ? '✅ Esta victoria BYE ha sido confirmada por el organizador'
                                : '⚠️ Esta victoria BYE está pendiente de confirmación del organizador'
                            }</p>
                        </div>
                        <div className="bye-info">
                            <h3>⭐ Victoria Automática</h3>
                            <p><strong>{jugadores[0] ? nombreConAlias(jugadores[0]) : partida.jugador1_nombre}</strong></p>
                            <p className="puntos-bye">{Number(partida.puntos_ronda_j1) || PR_BYE} Puntos de Ronda</p>
                            <p className="ronda-info">Ronda: {partida.ronda}</p>
                        </div>
                    </div>
                    <div className="modal-footer">
                        {esOrganizador && (
                            <button
                                onClick={() => handleConfirmar(!resultadoConfirmado)}
                                disabled={confirmando}
                                className={resultadoConfirmado ? 'btn-desconfirmar' : 'btn-confirmar-bye'}
                            >
                                {confirmando ? '⏳ Procesando...' : (resultadoConfirmado ? '🔓 Desconfirmar' : '✅ Confirmar Victoria BYE')}
                            </button>
                        )}
                        <button className="btn-cerrar" onClick={onClose}>Cerrar</button>
                    </div>
                </div>
            </div>
        );
    }

    // ─── CONFIRMADO (solo lectura) ─────────────────────────────────────────────
    if (resultadoConfirmado) {
        return (
            <div className="modal-overlay" onClick={onClose}>
                <div className="modal-content" onClick={(e) => e.stopPropagation()}>
                    <div className="modal-header confirmado">
                        <h3>✅ Resultado Confirmado - Mesa {partida.mesa}</h3>
                        <button className="btn-close confirmado" onClick={onClose}>✕</button>
                    </div>
                    <div className="modal-body">
                        <div className="alerta-confirmado">
                            <p>✅ Este resultado ha sido confirmado por el organizador</p>
                            <p className="nota-no-editable">Los datos ya no se pueden modificar</p>
                        </div>
                        <div className="resultados-grid" style={{ flexWrap: 'wrap' }}>
                            {jugadores.map((j, i) => (
                                <React.Fragment key={j.posicion}>
                                    {i > 0 && <div className="vs-divider">VS</div>}
                                    <div className="jugador-stats">
                                        <h4>{nombreConAlias(j)}</h4>
                                        {j.banda && <p>⚔️ {j.banda}</p>}
                                        <p><strong>Puntos de Victoria:</strong> {Number(j.puntos_victoria) || 0}</p>
                                        <p><strong>Puntos de Ronda:</strong> {Number(j.puntos_ronda) || 0}</p>
                                        <p><strong>Condiciones:</strong> {j.objetivos ?? '-'}</p>
                                    </div>
                                </React.Fragment>
                            ))}
                        </div>
                    </div>
                    <div className="modal-footer">
                        {esOrganizador && (
                            <button onClick={() => handleConfirmar(false)} disabled={confirmando} className="btn-desconfirmar">
                                {confirmando ? '⏳ Procesando...' : '🔓 Desconfirmar Resultado'}
                            </button>
                        )}
                        <button className="btn-cerrar" onClick={onClose}>Cerrar</button>
                    </div>
                </div>
            </div>
        );
    }

    // ─── MODO EDICIÓN ──────────────────────────────────────────────────────────
    const rivales = Math.max(jugadores.length - 1, 1);

    return (
        <div className="modal-overlay" onClick={onClose}>
            <div className="modal-content modal-edicion" onClick={(e) => e.stopPropagation()}>
                <div className="modal-header">
                    <h3>📝 Registrar Resultado - Mesa {partida.mesa}{jugadores.length > 2 ? ` (${jugadores.length} jugadores)` : ''}</h3>
                    <button className="btn-close" onClick={onClose}>✕</button>
                </div>

                <div className="modal-body">
                    <div className="alerta-pendiente">
                        <p>⚠️ Pendiente de confirmación del organizador</p>
                    </div>

                    {error && <div className="error-message"><p>❌ {error}</p></div>}

                    <div className="partida-info">
                        <p><strong>Ronda:</strong> {partida.ronda}</p>
                        {partida.nombre_partida && <p><strong>Escenario:</strong> {partida.nombre_partida}</p>}
                        <p className="tipo-escenario">
                            🎯 Más PV de la mesa: 5 PR · Empate: 2 PR · Perder: 1 PR · + PR de las condiciones de victoria
                        </p>
                    </div>

                    <div className="formulario-grid" style={jugadores.length > 2 ? { gridTemplateColumns: `repeat(auto-fit, minmax(220px, 1fr))`, display: 'grid', gap: '1rem' } : undefined}>
                        {jugadores.map((j, i) => {
                            const n = j.posicion;
                            const c = condiciones[n] || condicionesVacias();
                            const resultado = resultadoDe(n);
                            return (
                                <React.Fragment key={n}>
                                    {jugadores.length === 2 && i > 0 && <div className="vs-divider">VS</div>}
                                    <div className="jugador-resultado">
                                        <h4>{nombreConAlias(j)}</h4>
                                        {j.banda && <p style={{ margin: '0 0 0.5rem', color: '#666' }}>⚔️ {j.banda}</p>}

                                        <div className="form-group">
                                            <label>Puntos de Victoria: *</label>
                                            <input
                                                type="number" min="0" max="999" inputMode="numeric"
                                                value={pv[n] ?? 0}
                                                onChange={(e) => cambiarPv(n, e.target.value)}
                                                disabled={guardando}
                                            />
                                        </div>

                                        <div className="form-group condiciones-group">
                                            <label className="condiciones-titulo">🎯 Condiciones de victoria</label>
                                            {CONDICIONES_VICTORIA.map(cond => {
                                                if (cond.tipo === 'numero') {
                                                    const max = cond.id === 'lideres' ? rivales : 99;
                                                    return (
                                                        <label key={cond.id} className="checkbox-label" title={cond.descripcion}
                                                            style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                                            <input
                                                                type="number" min="0" max={max} inputMode="numeric"
                                                                value={c[cond.id] || 0}
                                                                onChange={(e) => cambiarCondicion(n, cond.id, Math.min(entero(e.target.value), max))}
                                                                disabled={guardando}
                                                                style={{ width: '4rem' }}
                                                            />
                                                            <span>{cond.label}{cond.id === 'lideres' ? ' (líderes)' : ' (PR)'}</span>
                                                        </label>
                                                    );
                                                }
                                                return (
                                                    <label key={cond.id} className="checkbox-label" title={cond.descripcion}>
                                                        <input
                                                            type="checkbox"
                                                            checked={!!c[cond.id]}
                                                            onChange={(e) => cambiarCondicion(n, cond.id, e.target.checked)}
                                                            disabled={guardando || cond.tipo === 'auto'}
                                                        />
                                                        <span>✅ {cond.label} (+{cond.puntos}){cond.tipo === 'auto' ? ' · automático' : ''}</span>
                                                    </label>
                                                );
                                            })}
                                        </div>

                                        <div className="resultado-badge" style={{ marginTop: '0.5rem' }}>
                                            {resultado === 'gana' ? '🏆 Gana' : resultado === 'empata' ? '🤝 Empata' : '➖ Pierde'}
                                            {' · '}{PR_RESULTADO[resultado]} + {puntosCondiciones(c)} = <strong>{prDe(n)} PR</strong>
                                        </div>
                                    </div>
                                </React.Fragment>
                            );
                        })}
                    </div>

                    <div className="resultado-preview">
                        <h4>Resultado:</h4>
                        <div className="resultado-badge">{textoResultado()}</div>
                        <p className="nota-calculo">💡 Gana quien tenga más Puntos de Victoria en la mesa</p>
                    </div>

                    {/* LEYENDA DE CONDICIONES */}
                    <div className="leyenda-condiciones">
                        <h4>📖 Condiciones de victoria</h4>
                        <div className="leyenda-grid">
                            {CONDICIONES_VICTORIA.map((cond, i) => (
                                <div key={cond.id} className="leyenda-item">
                                    <span className="leyenda-numero">{i + 1}</span>
                                    <div className="leyenda-texto">
                                        <strong>{cond.label} ({cond.tipo === 'numero' ? (cond.id === 'lideres' ? '+1 por líder' : 'PR variables') : `+${cond.puntos} PR`})</strong>
                                        <p>{cond.descripcion}</p>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>

                <div className="modal-footer">
                    <button className="btn-secondary" onClick={onClose} disabled={guardando}>Cancelar</button>
                    <button onClick={handleGuardar} disabled={guardando} className="btn-guardar">
                        {guardando ? '⏳ Guardando...' : '💾 Guardar Resultado'}
                    </button>
                </div>
            </div>
        </div>
    );
}

export default ModalRegistroPartidaDracula;