import React from 'react';
import { useSearchParams } from 'react-router-dom';
import ViewTabs from '../../components/ViewTabs';
import GdprRegister from '../GdprRegister';
import Members from '../Members';
import Keeping from '../privacy/Keeping';
import Requests from '../privacy/Requests';
import { HOME } from '../privacy/shared';

// Réglages → Données personnelles (v23.5): the requests of people, what is held about one of them, how long
// everything is kept, and the register of processing activities. The part is in the address (?partie=…)
const PARTS = [['demandes', 'Demandes', Requests], ['personne', 'Données d\'une personne', Members], ['conservation', 'Conservation', Keeping], ['registre', 'Registre des traitements', GdprRegister]];

export default function PersonalData() {
  const [params] = useSearchParams(), [id, , Part] = PARTS.find(([p]) => p === params.get('partie')) || PARTS[0];
  return (
    <div className="space-y-5">
      <ViewTabs label="Parties des données personnelles" path={HOME} param="partie" current={id} views={PARTS.map(([p, l]) => [p, l])} />
      <Part key={id} />
    </div>
  );
}
