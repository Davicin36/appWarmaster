import React from 'react';
import VistaEmparejamientosMorheim  from '../administrarTorneo/VistaEmparejamientosMorheim';

/**
 * Vista pública de emparejamientos para EPIC
 * Por ahora reutiliza el componente existente
 */
function VistaEmparejamientosPublicaMorheim({ torneoId }) {
    return <VistaEmparejamientosMorheim torneoId={torneoId} esVistaPublica={true} />;
}

export default VistaEmparejamientosPublicaMorheim;