import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';

import '@/estilos/modalEdicionEmparejamientos.css';

// ─────────────────────────────────────────────────────────────────────────────
// Datos que se muestran de cada jugador (genérico para todos los sistemas).
// Cada sistema puede pasar describirJugador(j) para personalizarlo
// (p.ej. SAGA traduce época y banda). Devuelve una lista de textos cortos.
// ─────────────────────────────────────────────────────────────────────────────
const detallesPorDefecto = (j) => {
    if (!j) return [];
    const d = [];
    if (j.club)                       d.push(`🏠 ${j.club}`);
    if (j.epoca)                      d.push(`📅 ${j.epoca}`);
    if (j.faccion)                    d.push(`⚔️ ${j.faccion}`);
    if (j.banda)                      d.push(`⚔️ ${j.banda}`);
    if (j.ejercito || j.nombre_ejercito) d.push(`🛡️ ${j.ejercito || j.nombre_ejercito}`);
    if (j.bando)                      d.push(`🚩 ${j.bando}`);
    return d;
};

const estiloPanel = {
    marginTop: '0.5rem', padding: '0.6rem 0.75rem', borderRadius: '8px',
    background: '#f5f7fa', border: '1px solid #e0e6ed', fontSize: '0.85rem', lineHeight: 1.5
};
const estiloChip = {
    display: 'inline-block', margin: '0.15rem 0.3rem 0.15rem 0', padding: '0.1rem 0.5rem',
    borderRadius: '999px', background: '#fff', border: '1px solid #d0d7e2'
};

function ModalEdicionEmparejamientos({
    emparejamiento,
    jugadores,
    equipos,
    esTorneoEquipos,
    onClose,
    onGuardar,
    campoIdJugador = 'id',      // Mordheim pasa 'jugador_id'; el resto sigue igual que antes
    describirJugador = null,    // opcional: (jugador) => ['texto', ...]
    maxJugadores = 2            // Drácula: mesas de 3 o 4 jugadores (jugador3_id, jugador4_id)
}) {
    const { t } = useTranslation();

    const aNumero = (v) => (v === null || v === undefined || v === '' ? null : Number(v));

    const [datos, setDatos] = useState({
        jugador1_id: aNumero(emparejamiento.jugador1_id),
        jugador2_id: aNumero(emparejamiento.jugador2_id),
        jugador3_id: aNumero(emparejamiento.jugador3_id),
        jugador4_id: aNumero(emparejamiento.jugador4_id),
        equipo1_id:  emparejamiento.equipo1_id  || null,
        equipo2_id:  emparejamiento.equipo2_id  || null,
        es_bye: emparejamiento.es_bye      || 0
    });

    // Por defecto usa j.id (comportamiento de siempre en todos los sistemas).
    // Un sistema puede indicar otro campo con la prop campoIdJugador.
    const getJugadorId     = (j) => Number(j[campoIdJugador] ?? j.id);
    const getJugadorNombre = (j) => {
        const nombre = [j.jugador_nombre || j.nombre, j.jugador_apellidos || j.apellidos].filter(Boolean).join(' ');
        return j.nombre_alias ? `${nombre} "${j.nombre_alias}"` : nombre;
    };
    // Posiciones de la mesa (2 en las partidas normales; hasta 4 en las mesas multijugador)
    const posiciones = [1, 2, 3, 4].slice(0, Math.min(Math.max(Number(maxJugadores) || 2, 2), 4));
    const ocupadoPorOtro = (id, n) => posiciones.some(k => k !== n && datos[`jugador${k}_id`] === id);

    const getDetalles = (j) => (describirJugador ? describirJugador(j) : detallesPorDefecto(j)) || [];

    // Texto de cada opción del desplegable: nombre + datos clave, para saber quién es quién
    const textoOpcion = (j) => {
        const det = getDetalles(j);
        return det.length > 0 ? `${getJugadorNombre(j)} · ${det.join(' · ')}` : getJugadorNombre(j);
    };

    const buscarJugador = (id) => (id == null ? null : jugadores.find(j => getJugadorId(j) === Number(id)) || null);
    const getEquipoId   = (eq) => Number(eq.id || eq.equipo_id);
    const buscarEquipo  = (id) => (id == null ? null : equipos.find(eq => getEquipoId(eq) === Number(id)) || null);
    const miembrosEquipo = (eq) => eq?.jugadores || eq?.miembros || [];

    const handleSubmit = (e) => {
        e.preventDefault();

        if (esTorneoEquipos) {
            if (!datos.equipo1_id) {
                alert(t('modal_emp.val_equipo1'));
                return;
            }
        } else {
            if (!datos.jugador1_id) {
                alert(t('modal_emp.val_jugador1'));
                return;
            }
            const elegidos = posiciones.map(n => datos[`jugador${n}_id`]).filter(v => v !== null);
            if (new Set(elegidos).size !== elegidos.length) {
                alert(t('modal_emp.val_mismo_jugador'));
                return;
            }
        }

        if (!esTorneoEquipos && maxJugadores > 2) {
            // Mesas de varios jugadores: se compactan los huecos (1, 2, 3, 4 sin saltos)
            const ids = posiciones.map(n => datos[`jugador${n}_id`]).filter(v => v !== null);
            const compactado = { ...datos };
            [1, 2, 3, 4].forEach((n, i) => { compactado[`jugador${n}_id`] = ids[i] ?? null; });
            compactado.es_bye = ids.length === 1 ? 1 : 0;
            onGuardar(compactado);
            return;
        }

        onGuardar(datos);
    };

    // Ficha del jugador seleccionado
    const FichaJugador = ({ jugador }) => {
        if (!jugador) return null;
        const det = getDetalles(jugador);
        return (
            <div style={estiloPanel}>
                <div><strong>👤 {getJugadorNombre(jugador)}</strong></div>
                {det.length > 0 && <div>{det.map((d, i) => <span key={i} style={estiloChip}>{d}</span>)}</div>}
            </div>
        );
    };

    // Ficha del equipo seleccionado: sus miembros con sus datos
    const FichaEquipo = ({ equipo }) => {
        if (!equipo) return null;
        const miembros = miembrosEquipo(equipo);
        return (
            <div style={estiloPanel}>
                <div><strong>🏆 {equipo.nombre_equipo}</strong>{equipo.club ? ` · 🏠 ${equipo.club}` : ''}</div>
                {miembros.length > 0 && (
                    <ul style={{ margin: '0.35rem 0 0', paddingLeft: '1.1rem' }}>
                        {miembros.map((m, i) => {
                            const det = getDetalles(m);
                            return (
                                <li key={m.id || i}>
                                    {getJugadorNombre(m)}{det.length > 0 && <span style={{ color: '#555' }}> · {det.join(' · ')}</span>}
                                </li>
                            );
                        })}
                    </ul>
                )}
            </div>
        );
    };

    const textoEquipo = (eq) => {
        const n = miembrosEquipo(eq).length;
        return n > 0 ? `${eq.nombre_equipo} (${n})` : eq.nombre_equipo;
    };

    return (
        <div className="modal-overlay" onClick={onClose}>
            <div className="modal-edicion-emp" onClick={(e) => e.stopPropagation()}>
                <div className="modal-header">
                    <h3>✏️ {t('modal_emp.titulo')}</h3>
                    <span className="mesa-info">{t('modal_emp.mesa', { num: emparejamiento.mesa || emparejamiento.index + 1 })}</span>
                    <button className="btn-close" onClick={onClose}>✕</button>
                </div>

                <form onSubmit={handleSubmit}>
                    <div className="modal-body">
                        {esTorneoEquipos ? (
                            // ==========================================
                            // EDICIÓN PARA EQUIPOS (SAGA)
                            // ==========================================
                            <>
                                <div className="form-group">
                                    <label>{t('modal_emp.equipo1')} *</label>
                                    <select
                                        value={datos.equipo1_id || ''}
                                        onChange={(e) => setDatos({ ...datos, equipo1_id: e.target.value ? parseInt(e.target.value) : null })}
                                        required
                                    >
                                        <option value="">-- {t('modal_emp.seleccionar_equipo')} --</option>
                                        {equipos.map(eq => (
                                            <option key={getEquipoId(eq)} value={getEquipoId(eq)}
                                                disabled={getEquipoId(eq) === Number(datos.equipo2_id)}>
                                                {textoEquipo(eq)}
                                            </option>
                                        ))}
                                    </select>
                                    <FichaEquipo equipo={buscarEquipo(datos.equipo1_id)} />
                                </div>

                                <div className="vs-divider">⚔️ VS</div>

                                <div className="form-group">
                                    <label>{t('modal_emp.equipo2')}</label>
                                    <select
                                        value={datos.equipo2_id || ''}
                                        onChange={(e) => {
                                            const value = e.target.value;
                                            setDatos({ ...datos, equipo2_id: value ? parseInt(value) : null, es_bye: value ? 0 : 1 });
                                        }}
                                    >
                                        <option value="">⭐ {t('modal_emp.bye_opcion')}</option>
                                        {equipos.map(eq => (
                                            <option key={getEquipoId(eq)} value={getEquipoId(eq)}
                                                disabled={getEquipoId(eq) === Number(datos.equipo1_id)}>
                                                {textoEquipo(eq)}
                                            </option>
                                        ))}
                                    </select>
                                    <FichaEquipo equipo={buscarEquipo(datos.equipo2_id)} />
                                </div>

                                {datos.es_bye === 1 && (
                                    <div className="aviso-bye">⭐ {t('modal_emp.aviso_bye_equipo')}</div>
                                )}
                            </>
                        ) : maxJugadores > 2 ? (
                            // ==========================================
                            // MESAS DE 3-4 JUGADORES (DRÁCULA)
                            // ==========================================
                            <>
                                {posiciones.map((n, i) => (
                                    <React.Fragment key={n}>
                                        {i > 0 && <div className="vs-divider">⚔️ VS</div>}
                                        <div className="form-group">
                                            <label>{t('modal_emp.jugador_n', { n, defaultValue: `Jugador ${n}` })}{n === 1 ? ' *' : ''}</label>
                                            <select
                                                value={datos[`jugador${n}_id`] || ''}
                                                onChange={(e) => setDatos({ ...datos, [`jugador${n}_id`]: e.target.value ? parseInt(e.target.value) : null })}
                                                required={n === 1}
                                            >
                                                <option value="">{n === 1 ? `-- ${t('modal_emp.seleccionar_jugador')} --` : '— Sin jugador —'}</option>
                                                {jugadores.map(j => (
                                                    <option key={getJugadorId(j)} value={getJugadorId(j)}
                                                        disabled={ocupadoPorOtro(getJugadorId(j), n)}>
                                                        {textoOpcion(j)}
                                                    </option>
                                                ))}
                                            </select>
                                            <FichaJugador jugador={buscarJugador(datos[`jugador${n}_id`])} />
                                        </div>
                                    </React.Fragment>
                                ))}
                                {posiciones.filter(n => datos[`jugador${n}_id`]).length === 1 && (
                                    <div className="aviso-bye">⭐ {t('modal_emp.aviso_bye_jugador')}</div>
                                )}
                            </>
                        ) : (
                            // ==========================================
                            // EDICIÓN PARA INDIVIDUALES (TODOS LOS SISTEMAS)
                            // ==========================================
                            <>
                                <div className="form-group">
                                    <label>{t('modal_emp.jugador1')} *</label>
                                    <select
                                        value={datos.jugador1_id || ''}
                                        onChange={(e) => setDatos({ ...datos, jugador1_id: e.target.value ? parseInt(e.target.value) : null })}
                                        required
                                    >
                                        <option value="">-- {t('modal_emp.seleccionar_jugador')} --</option>
                                        {jugadores.map(j => (
                                            <option key={getJugadorId(j)} value={getJugadorId(j)}
                                                disabled={getJugadorId(j) === datos.jugador2_id}>
                                                {textoOpcion(j)}
                                            </option>
                                        ))}
                                    </select>
                                    <FichaJugador jugador={buscarJugador(datos.jugador1_id)} />
                                </div>

                                <div className="vs-divider">⚔️ VS</div>

                                <div className="form-group">
                                    <label>{t('modal_emp.jugador2')}</label>
                                    <select
                                        value={datos.jugador2_id || ''}
                                        onChange={(e) => {
                                            const value = e.target.value;
                                            setDatos({ ...datos, jugador2_id: value ? parseInt(value) : null, es_bye: value ? 0 : 1 });
                                        }}
                                    >
                                        <option value="">⭐ {t('modal_emp.bye_opcion')}</option>
                                        {jugadores.map(j => (
                                            <option key={getJugadorId(j)} value={getJugadorId(j)}
                                                disabled={getJugadorId(j) === datos.jugador1_id}>
                                                {textoOpcion(j)}
                                            </option>
                                        ))}
                                    </select>
                                    <FichaJugador jugador={buscarJugador(datos.jugador2_id)} />
                                </div>

                                {datos.es_bye === 1 && (
                                    <div className="aviso-bye">⭐ {t('modal_emp.aviso_bye_jugador')}</div>
                                )}
                            </>
                        )}
                    </div>

                    <div className="modal-footer">
                        <button type="button" onClick={onClose} className="btn-secondary">
                            ❌ {t('botones.cancelar')}
                        </button>
                        <button type="submit" className="btn-primary">
                            ✅ {t('botones.guardar')}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}

export default ModalEdicionEmparejamientos;