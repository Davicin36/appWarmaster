import React from 'react';
import VistaClasificacionMorheim from '../administrarTorneo/VistaClasificacionMorheim';

/**
 * Vista pública de clasificación para SAGA
 * Reutiliza el componente de administración (es de solo lectura)
 */
function VistaClasificacionPublicaMorheim({ torneoId }) {
    return <VistaClasificacionMorheim torneoId={torneoId} />;
}

export default VistaClasificacionPublicaMorheim;