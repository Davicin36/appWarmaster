//SAGA
import InscripcionSagaIndividual from '@/componentesSaga/inscripciones/InscripcionSagaIndividual';
import InscripcionSagaEquipos from '@/componentesSaga/inscripciones/InscripcionSagaEquipos';

//WARMASTER
import InscripcionWarmasterIndividual from '@/componentesWarmaster/inscripcionWarmasterIndividual';

//FOW
import InscripcionFowIndividual from '@/componentesFow/InscripcionFowIndividual';

//MORHEIM
import InscripcionMorheimIndividual from '@/componentesMorheim/InscripcionMorheimIndividual';

//EPIC ARMAGEDON
import InscripcionEpicIndividual from '@/componentesEpic/InscripcionEpicIndividual';

//DRACULA´S AMERICA
import InscripcionDraculaIndividual from '@/componentesDracula/InscripcionDraculaIndividual';
/*
//BOLT ACTION
import inscripcionBoltIndividual from '../componentesBolt/inscripciones/inscripcionBoltIndividual';
*/

export const REGISTRO_INSCRIPCIONES ={
    "SAGA": {
        "Individual" : InscripcionSagaIndividual,
        "Por equipos" : InscripcionSagaEquipos
    },
    "WARMASTER": {
        "Individual": InscripcionWarmasterIndividual,
        "Por equipos": null
    },
    "FOW": {
        "Individual": InscripcionFowIndividual,
        "Por equipos": null
    },
     "EPIC": {
        "Individual": InscripcionEpicIndividual,
        "Por equipos": null
    },
     "DRACULA": {
        "Individual": InscripcionDraculaIndividual,
        "Por equipos": null
    },
     "MORDHEIM": {
        "Individual": InscripcionMorheimIndividual,
        "Por equipos": null
    },
    /*
     "BOLT": {
        "Individual": InscripcionBoltIndividual,
        "Por equipos": null
    }
    */
   /*
     "PUNKA": {
        "Individual": InscripcionPunkaIndividual,
        "Por equipos": null
    }
    */
}
