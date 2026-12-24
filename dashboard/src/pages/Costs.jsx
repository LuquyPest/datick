import React from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import CostReport from './costs/CostReport';
import CostRates from './costs/CostRates';
import TicketCost from './costs/TicketCost';

// Coûts (v5.4, utils/costs.js). v21.4: the report, the rates, and where the cost of one ticket comes from
export default function Costs() {
  return (
    <Routes>
      <Route index element={<CostReport />} />
      <Route path="taux" element={<CostRates />} />
      <Route path="tickets/:ticketId" element={<TicketCost />} />
      <Route path="*" element={<Navigate to="/couts" replace />} />
    </Routes>
  );
}
