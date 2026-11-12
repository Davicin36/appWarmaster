import React, { useState } from 'react';
import torneosMorheimApi from '@/servicios/apiMorheim';
import '@/estilos/modalPartidas.css';

// ==========================================
// REGISTRO DE RESULTADO - MORDHEIM
// - Cada jugador: puntos de partida, valor de banda y nº de minis (tras la partida)
// - El ganador se elige con botones: Gana J1 / Gana J2 / Han perdido los dos
//   (no hay empates). Ganador 4 PV, perdedor 1 PV. Derrota de ambos: 1 PV los dos
// - Puntos de victoria de la partida = PV del resultado (4/1) + puntos de partida
//   (el backend los guarda ya sumados en puntos_victoria_j1/j2)
// ==========================================

const valorInicial = (v) => (v === null || v === undefined ? '' : String(v));

// '' → null, '12' → 12
const aNumero = (v) => {
    if (v === '' || v === null || v === undefined) return null;
    const n = parseInt(v, 10);
    return Number.isNaN(n) ? null : n;
};

function ModalRegistroPartidaMorheim({ partida, torneoId, onClose, onGuardar, esOrganizador = false }) {
    const idTorneo = torneoId || partida.torneo_id;
    const resultadoConfirmado = !!partida.resultado_confirmado;
    const esBye = Number(partida.es_bye) === 1 || !partida.jugador2_id;

    const nombreJ1 = `${partida.jugador1_nombre || ''} ${partida.jugador1_apellidos || ''}`.trim() || 'Jugador 1';
    const nombreJ2 = `${partida.jugador2_nombre || ''} ${partida.jugador2_apellidos || ''}`.trim() || 'Jugador 2';
    const bandaJ1 = partida.jugador1_nombre_banda || partida.jugador1_banda || partida.jugador1?.banda;
    const bandaJ2 = partida.jugador2_nombre_banda || partida.jugador2_banda || partida.jugador2?.banda;

    // Si la partida aún no tiene resultado, los campos empiezan vacíos (no en 0)
    const yaTieneResultado = partida.resultado_pm && partida.resultado_pm !== 'pendiente';

    const [datos, setDatos] = useState({
        puntos_partida_j1: yaTieneResultado ? valorInicial(partida.puntos_partida_j1) : '',
        puntos_partida_j2: yaTieneResultado ? valorInicial(partida.puntos_partida_j2) : '',
        valor_banda_j1:    yaTieneResultado ? valorInicial(partida.valor_banda_j1) : '',
        valor_banda_j2:    yaTieneResultado ? valorInicial(partida.valor_banda_j2) : '',
        cantidad_minis_j1: yaTieneResultado ? valorInicial(partida.cantidad_minis_j1) : '',
        cantidad_minis_j2: yaTieneResultado ? valorInicial(partida.cantidad_minis_j2) : '',
    });
    // 'j1' | 'j2' | 'ambos' | null
    const GANADOR_DESDE_BD = { victoria_j1: 'j1', victoria_j2: 'j2', derrota_ambos: 'ambos' };
    const [ganador, setGanador] = useState(GANADOR_DESDE_BD[partida.resultado_pm] || null);

    const [guardando, setGuardando] = useState(false);
    const [confirmando, setConfirmando] = useState(false);
    const [error, setError] = useState(null);

    const handleChange = (campo, valor) => {
        // Solo dígitos (permite vaciar el campo)
        if (valor !== '' && !/^\d+$/.test(valor)) return;
        setDatos(prev => ({ ...prev, [campo]: valor }));
        setError(null);
    };

    // ==========================================
    // CÁLCULO Y VALIDACIÓN
    // ==========================================

    const ppJ1 = aNumero(datos.puntos_partida_j1);
    const ppJ2 = aNumero(datos.puntos_partida_j2);

    // El resultado lo decide el botón elegido, no los puntos de partida
    const calcularResultado = () => {
        switch (ganador) {
            case 'j1':    return { tipo: 'victoria_j1',   pvJ1: 4, pvJ2: 1 };
            case 'j2':    return { tipo: 'victoria_j2',   pvJ1: 1, pvJ2: 4 };
            case 'ambos': return { tipo: 'derrota_ambos', pvJ1: 1, pvJ2: 1 };
            default:      return null;
        }
    };

    const resultado = calcularResultado();

    const textoPreview = () => {
        if (!resultado) return '⏳ Elige quién ha ganado';
        switch (resultado.tipo) {
            case 'victoria_j1':   return `🏆 Gana ${nombreJ1}`;
            case 'victoria_j2':   return `🏆 Gana ${nombreJ2}`;
            default:              return '❌ Han perdido los dos';
        }
    };

    // Puntos que suma cada jugador a la clasificación: PV + puntos de partida
    const sumaClasificacion = (n) => {
        if (!resultado) return null;
        const pv = n === 1 ? resultado.pvJ1 : resultado.pvJ2;
        const pp = (n === 1 ? ppJ1 : ppJ2) ?? 0;
        return { pv, pp, total: pv + pp };
    };

    const validar = () => {
        const faltan = [];
        if (aNumero(datos.puntos_partida_j1) === null) faltan.push(`puntos de partida de ${nombreJ1}`);
        if (aNumero(datos.puntos_partida_j2) === null) faltan.push(`puntos de partida de ${nombreJ2}`);
        if (aNumero(datos.valor_banda_j1) === null) faltan.push(`valor de banda de ${nombreJ1}`);
        if (aNumero(datos.valor_banda_j2) === null) faltan.push(`valor de banda de ${nombreJ2}`);
        if (aNumero(datos.cantidad_minis_j1) === null) faltan.push(`minis de ${nombreJ1}`);
        if (aNumero(datos.cantidad_minis_j2) === null) faltan.push(`minis de ${nombreJ2}`);

        if (!ganador) faltan.unshift('quién ha ganado');

        if (faltan.length > 0) return `Faltan datos: ${faltan.join(', ')}`;
        return null;
    };

    // ==========================================
    // GUARDAR / CONFIRMAR
    // ==========================================

    const handleGuardar = async () => {
        const mensajeError = validar();
        if (mensajeError) {
            setError(mensajeError);
            return;
        }

        try {
            setGuardando(true);
            setError(null);

            await torneosMorheimApi.registrarPartida(idTorneo, partida.id, {
                puntos_partida_j1: aNumero(datos.puntos_partida_j1),
                puntos_partida_j2: aNumero(datos.puntos_partida_j2),
                valor_banda_j1:    aNumero(datos.valor_banda_j1),
                valor_banda_j2:    aNumero(datos.valor_banda_j2),
                cantidad_minis_j1: aNumero(datos.cantidad_minis_j1),
                cantidad_minis_j2: aNumero(datos.cantidad_minis_j2),
                ganador,                               // 'j1' | 'j2' | 'ambos'
                derrota_ambos:     ganador === 'ambos'  // compatibilidad
            });

            alert(`✅ Resultado guardado\n\n${textoPreview()}\n\n⚠️ Pendiente de confirmación del organizador`);
            if (onGuardar) onGuardar();

        } catch (err) {
            console.error('❌ Error al guardar resultado:', err);
            setError(err.message || 'Error al guardar el resultado');
        } finally {
            setGuardando(false);
        }
    };

    const handleConfirmar = async (confirmar) => {
        const mensaje = confirmar
            ? '¿Confirmar este resultado?\n\nLos puntos contarán en la clasificación.'
            : (esBye
                ? '¿Desconfirmar este BYE?\n\nEl jugador perderá los 4 PV del BYE.'
                : '¿Desconfirmar este resultado?\n\nDejará de contar en la clasificación y se podrá corregir.');

        if (!window.confirm(mensaje)) return;

        try {
            setConfirmando(true);
            await torneosMorheimApi.confirmarResultado(idTorneo, partida.id, confirmar);
            if (onGuardar) onGuardar();
        } catch (err) {
            console.error('❌ Error al confirmar:', err);
            alert(`❌ Error: ${err.message}`);
        } finally {
            setConfirmando(false);
        }
    };

    // ==========================================
    // BYE
    // ==========================================

    if (esBye) {
        return (
            <div className="modal-overlay" onClick={onClose}>
                <div className="modal-content" onClick={(e) => e.stopPropagation()}>
                    <div className={`modal-header ${resultadoConfirmado ? 'confirmado' : ''}`}>
                        <h3>⭐ BYE - Mesa {partida.mesa}</h3>
                        <button className="btn-close" onClick={onClose}>✕</button>
                    </div>
                    <div className="modal-body">
                        <div className="bye-info">
                            <h3>⭐ Victoria automática</h3>
                            <p><strong>{nombreJ1}</strong></p>
                            {bandaJ1 && <p>⚔️ {bandaJ1}</p>}
                            <p className="puntos-bye">4 Puntos de Victoria</p>
                            <p className="ronda-info">Ronda {partida.ronda}</p>
                            <p className="ronda-info">
                                {resultadoConfirmado ? '✅ Contabilizado en la clasificación' : '⚠️ No contabilizado (desconfirmado)'}
                            </p>
                        </div>
                    </div>
                    <div className="modal-footer">
                        {esOrganizador && (
                            <button
                                onClick={() => handleConfirmar(!resultadoConfirmado)}
                                disabled={confirmando}
                                className={resultadoConfirmado ? 'btn-desconfirmar' : 'btn-confirmar-bye'}
                            >
                                {confirmando ? '⏳ Procesando...' : (resultadoConfirmado ? '🔓 Desconfirmar BYE' : '✅ Confirmar BYE')}
                            </button>
                        )}
                        <button className="btn-cerrar" onClick={onClose}>Cerrar</button>
                    </div>
                </div>
            </div>
        );
    }

    // ==========================================
    // CONFIRMADO (solo lectura)
    // ==========================================

    if (resultadoConfirmado) {
        const ganaJ1 = partida.resultado_pm === 'victoria_j1';
        const ganaJ2 = partida.resultado_pm === 'victoria_j2';

        const fichaJugador = (n, nombre, banda, gana) => (
            <div className="jugador-stats">
                <h4>{gana && '🏆 '}{nombre}</h4>
                {banda && <p>⚔️ {banda}</p>}
                <p><strong>Puntos de partida:</strong> {partida[`puntos_partida_j${n}`] ?? '-'}</p>
                <p><strong>Puntos de victoria:</strong> {partida[`puntos_victoria_j${n}`] ?? 0} <small>(resultado + puntos de partida)</small></p>
                <p><strong>Valor de banda:</strong> {partida[`valor_banda_j${n}`] ?? '-'}</p>
                <p><strong>Minis:</strong> {partida[`cantidad_minis_j${n}`] ?? '-'}</p>
            </div>
        );

        return (
            <div className="modal-overlay" onClick={onClose}>
                <div className="modal-content" onClick={(e) => e.stopPropagation()}>
                    <div className="modal-header confirmado">
                        <h3>✅ Resultado confirmado - Mesa {partida.mesa}</h3>
                        <button className="btn-close confirmado" onClick={onClose}>✕</button>
                    </div>
                    <div className="modal-body">
                        <div className="alerta-confirmado">
                            <p>✅ Este resultado ya cuenta en la clasificación</p>
                            <p className="nota-no-editable">Para corregirlo, el organizador debe desconfirmarlo</p>
                        </div>
                        {partida.resultado_pm === 'derrota_ambos' && (
                            <div className="alerta-pendiente"><p>❌ Derrota de ambos jugadores</p></div>
                        )}
                        <div className="resultados-grid">
                            {fichaJugador(1, nombreJ1, bandaJ1, ganaJ1)}
                            <div className="vs-divider">VS</div>
                            {fichaJugador(2, nombreJ2, bandaJ2, ganaJ2)}
                        </div>
                    </div>
                    <div className="modal-footer">
                        {esOrganizador && (
                            <button onClick={() => handleConfirmar(false)} disabled={confirmando} className="btn-desconfirmar">
                                {confirmando ? '⏳ Procesando...' : '🔓 Desconfirmar resultado'}
                            </button>
                        )}
                        <button className="btn-cerrar" onClick={onClose}>Cerrar</button>
                    </div>
                </div>
            </div>
        );
    }

    // ==========================================
    // EDICIÓN
    // ==========================================

    const campo = (n, clave, etiqueta, ayuda) => (
        <div className="form-group">
            <label>{etiqueta} *</label>
            <input
                type="text"
                inputMode="numeric"
                value={datos[`${clave}_j${n}`]}
                onChange={(e) => handleChange(`${clave}_j${n}`, e.target.value.trim())}
                disabled={guardando}
                placeholder={ayuda}
            />
        </div>
    );

    const bloqueJugador = (n, nombre, banda) => {
        const gana = resultado?.tipo === `victoria_j${n}`;
        return (
            <div className="jugador-resultado" style={gana ? { outline: '2px solid #4caf50', borderRadius: 8 } : undefined}>
                <h4>{gana && '🏆 '}{nombre}</h4>
                {banda && <p className="faccion">⚔️ {banda}</p>}
                {campo(n, 'puntos_partida', 'Puntos de partida', 'Puntos del escenario')}
                {campo(n, 'valor_banda', 'Valor de banda', 'Tras la partida')}
                {campo(n, 'cantidad_minis', 'Cantidad de minis', 'Tras la partida')}
            </div>
        );
    };

    const colorPreview =
        !resultado ? '#9e9e9e' :
        resultado.tipo === 'derrota_ambos' ? '#ff9800' : '#4caf50';

    return (
        <div className="modal-overlay" onClick={onClose}>
            <div className="modal-content modal-edicion" onClick={(e) => e.stopPropagation()}>
                <div className="modal-header">
                    <h3>📝 {yaTieneResultado ? 'Corregir' : 'Registrar'} resultado - Mesa {partida.mesa}</h3>
                    <button className="btn-close" onClick={onClose}>✕</button>
                </div>

                <div className="modal-body">
                    <div className="partida-info">
                        <p><strong>Ronda:</strong> {partida.ronda}</p>
                        {partida.nombre_partida && <p className="tipo-escenario">🗺️ {partida.nombre_partida}</p>}
                    </div>

                    <div className="formulario-grid">
                        {bloqueJugador(1, nombreJ1, bandaJ1)}
                        <div className="vs-divider">VS</div>
                        {bloqueJugador(2, nombreJ2, bandaJ2)}
                    </div>

                    <div className="form-group selector-ganador" style={{ marginTop: 12 }}>
                        <label>¿Quién ha ganado? *</label>
                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                            {[
                                { valor: 'j1',    texto: `🏆 Gana ${nombreJ1}`, color: '#4caf50' },
                                { valor: 'j2',    texto: `🏆 Gana ${nombreJ2}`, color: '#4caf50' },
                                { valor: 'ambos', texto: '❌ Han perdido los dos', color: '#ff9800' }
                            ].map(op => {
                                const activo = ganador === op.valor;
                                return (
                                    <button
                                        key={op.valor}
                                        type="button"
                                        onClick={() => { setGanador(op.valor); setError(null); }}
                                        disabled={guardando}
                                        aria-pressed={activo}
                                        style={{
                                            flex: '1 1 160px',
                                            padding: '10px 12px',
                                            borderRadius: 8,
                                            border: `2px solid ${op.color}`,
                                            background: activo ? op.color : 'transparent',
                                            color: activo ? '#fff' : op.color,
                                            fontWeight: 'bold',
                                            cursor: 'pointer'
                                        }}
                                    >
                                        {op.texto}
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    <div className="resultado-preview">
                        <h4>Resultado:</h4>
                        <div className="resultado-badge" style={{ borderColor: colorPreview, color: colorPreview }}>
                            {textoPreview()}
                        </div>
                        {sumaClasificacion(1) && (
                            <div className="nota-calculo" style={{ marginTop: 8 }}>
                                <p>📊 <strong>{nombreJ1}</strong> · {sumaClasificacion(1).pv} (resultado) + {sumaClasificacion(1).pp} (partida) = <strong>{sumaClasificacion(1).total} PV</strong></p>
                                <p>📊 <strong>{nombreJ2}</strong> · {sumaClasificacion(2).pv} (resultado) + {sumaClasificacion(2).pp} (partida) = <strong>{sumaClasificacion(2).total} PV</strong></p>
                            </div>
                        )}
                        <p className="nota-calculo">
                            💡 Puntos de victoria = resultado (4 ganar / 1 perder) + puntos de partida. Desempate: valor de banda y minis
                        </p>
                    </div>

                    {error && <div className="error-message"><p>❌ {error}</p></div>}

                    <div className="alerta-pendiente">
                        <p>⚠️ Tras guardar, el organizador tiene que confirmar el resultado para que cuente</p>
                    </div>
                </div>

                <div className="modal-footer">
                    <button className="btn-secondary" onClick={onClose} disabled={guardando}>Cancelar</button>
                    <button
                        onClick={handleGuardar}
                        disabled={guardando || !ganador}
                        className="btn-guardar"
                    >
                        {guardando ? '⏳ Guardando...' : '💾 Guardar resultado'}
                    </button>
                </div>
            </div>
        </div>
    );
}

export default ModalRegistroPartidaMorheim;