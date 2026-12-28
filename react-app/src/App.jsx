import {useEffect, useMemo, useRef, useState} from 'react';
import {appliedPaid, canRenewInterest, cash, cents, dateFormat, daysUntil, deleteExpensePayment, download, due, expenseCategories, expenseFrequencies, expensesCsv, incomeSources, installmentDate, installmentWithInterest, installmentsOf, isExpenseDone, isInterestRenewal, isRefinanceSettlement, isWeeklyExtension, loanBalanceBreakdown, money, monthlyExpenseSummary, monthlyIncomeSummary, monthlyLoanTotals, nextExpenseDue, nextUnpaidIndex, opening, paidOffClients, paymentsOf, portfolioBreakdown, registerExpensePayment, remaining, renewInterestLoan, renewalAmount, renewalBlockedReason, renewalCapital, renewalDue, renewalInterest, reportCsv, reportLoanEntries, reportRows, sum, today, totalPaid, valid, validDate, validRate, whatsappNumber, withFriends} from './model.js';

const empty = {loans:[], friends:[]};
const key = 'mis-prestamos-v1';
const routes = [['panel','Panel principal'],['clientes','Clientes'],['nuevo','Préstamos'],['calendario','Calendario'],['pagos','Pagos'],['comprobantes','Comprobantes'],['solicitudes','Solicitudes'],['morosidad','Morosidad'],['reportes','Reportes'],['gastos','Ingresos y gastos']];
const frequencyNames = {week:'Semanal',fortnight:'Quincenal',month:'Mensual'};
const monthNames = ['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
const paymentPeriods = [['range','Fechas'],['today','Hoy'],['week','Semana'],['month','Mes'],['year','Año']];
const chartNumber = value => new Intl.NumberFormat('es-PE',{maximumFractionDigits:2}).format(value / 100);
const normalize = value => value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('es');
const firstDue = (issued,frequency) => validDate(issued) ? due(issued,frequency,1) : '';
const datePlusDays = (value,days) => { const date=new Date(`${value}T12:00:00Z`); date.setUTCDate(date.getUTCDate()+days); return date.toISOString().slice(0,10); };
const loanLabel = (loan,index) => `${loan.person} · N.º ${index+1} · ${frequencyNames[loan.frequency]} · ${dateFormat(isWeeklyExtension(loan)?installmentDate(loan,Math.min(nextUnpaidIndex(loan),loan.count-1)):loan.first)} · ${money(remaining(loan))} pendiente`;
const initialLoan = () => ({person:'',type:'new',principal:'',refinanceLoanId:'',issued:today(),frequency:'week',count:'4',amount:'',first:firstDue(today(),'week')});
const initialPayment = () => ({loanId:'',amount:'',date:today(),kind:'regular'});
const initialExpense = () => ({id:null,name:'',category:'Servicios',amount:'',frequency:'month',dueDate:today(),notifyWhatsapp:true,notifyDaysBefore:'1',notes:''});
const initialIncome = () => ({id:null,date:today(),source:'Planilla semanal',description:'',amount:'',fromLoanCash:false});

function initialData() {
  const server = window.__PRESTAMOS_BOOTSTRAP__;
  if (server) return valid(server.data) ? withFriends(server.data) : null;
  try {
    const raw = localStorage.getItem(key);
    const data = raw ? JSON.parse(raw) : empty;
    return valid(data) ? withFriends(data) : null;
  } catch { return null; }
}

function Table({headers, rows, emptyText, className=''}) {
  if (!rows.length) return <p className="muted">{emptyText}</p>;
  return <div className={`scroll-table ${className}`}><table><thead><tr>{headers.map(header => <th key={header}>{header}</th>)}</tr></thead>
    <tbody>{rows.map((row,index) => <tr key={index}>{row.map((cell,n) => <td key={n} data-label={headers[n]}>{cell}</td>)}</tr>)}</tbody></table></div>;
}

function Metric({label,value,detail,accent=false}) {
  return <section className={accent?'accent-card':''}><span>{label}</span><div className="metric">{value}</div>{detail&&<small>{detail}</small>}</section>;
}

function MonthlyLoansChart({rows, year, years, onYearChange}) {
  const max = Math.max(1, ...rows.flatMap(row => [row.capital, row.interest]));
  const chartScroll = useRef(null);
  useEffect(() => {
    const latest = rows.reduce((last,row,index) => row.capital || row.interest ? index : last, -1);
    if (chartScroll.current && latest >= 0) {
      chartScroll.current.scrollLeft = Math.max(0, latest * 88 - (chartScroll.current.clientWidth - 88) / 2);
    }
  }, [rows, year]);
  return <section className="monthly-loans-chart">
    <div className="section-head chart-heading"><div><h2>Capital e interés pactado por mes</h2><p className="muted">Desembolsos e interés pactado, incluido el nuevo interés de las renovaciones. Valores en soles.</p></div>
      <label>Año<select value={year} onChange={event=>onYearChange(Number(event.target.value))}>{years.map(value=><option key={value} value={value}>{value}</option>)}</select></label>
    </div>
    <div className="chart-legend"><span><i className="legend-capital"/>Capital prestado</span><span><i className="legend-interest"/>Interés pactado</span></div>
    {rows.every(row=>row.capital===0&&row.interest===0)&&<p className="muted chart-empty">Todavía no hay préstamos desembolsados en {year}.</p>}
    <p className="chart-swipe-hint">Desliza para ver los demás meses ↔</p>
    <div className="monthly-chart-scroll" ref={chartScroll} role="region" aria-label={`Gráfica mensual de préstamos de ${year}; desplázate horizontalmente para ver otros meses`} tabIndex={0}>
      <div className="monthly-chart-bars">{rows.map(row=><div className="chart-month" key={row.month} role="group" aria-label={`${monthNames[row.month]}: capital ${money(row.capital)}, interés pactado ${money(row.interest)}`}>
        <div className="chart-pair">{[['capital',row.capital],['interest',row.interest]].map(([kind,value])=><div className="chart-series" key={kind} title={money(value)} aria-hidden="true">
          <span className="chart-value">{value ? chartNumber(value) : ''}</span>
          <span className={`chart-bar ${kind}`} style={{height:value ? `${Math.max(5, Math.round(value / max * 150))}px` : 0}}/>
        </div>)}</div>
        <span className="chart-month-name">{monthNames[row.month]}</span>
      </div>)}</div>
    </div>
  </section>;
}

function WhatsAppButton({item,data}) {
  const contact = data.friends.find(friend => friend.person === item.loan.person);
  const number = whatsappNumber(contact?.phone ?? '');
  const status = !item.left ? 'figura pagada' : item.date < today() ? `venció el ${dateFormat(item.date)}` : item.date === today() ? `vence hoy ${dateFormat(item.date)}` : `vence el ${dateFormat(item.date)}`;
  const message = `Hola ${item.loan.person}, la cuota del préstamo ${item.reference} ${status}. ${item.left ? `Saldo pendiente: ${money(item.left)}. ` : ''}Gracias.`;
  return <button type="button" className="wa-button" title={number?'Abrir mensaje en WhatsApp':'Agrega el teléfono del cliente'} aria-label={`WhatsApp para ${item.loan.person}`} disabled={!number}
    onClick={() => window.open(`https://wa.me/${number}?text=${encodeURIComponent(message)}`,'_blank','noopener,noreferrer')} />;
}

function clientLoansMessage(friend,loans,schedule,current) {
  const own=loans.map((loan,index)=>({loan,index})).filter(({loan})=>loan.person===friend.person);
  const lines=[`Hola ${friend.person}, te comparto el estado de tus préstamos al ${dateFormat(current)}.`];
  if (!own.length) lines.push('No tienes préstamos registrados.');
  for (const {loan,index} of own) {
    const parts=schedule.filter(item=>item.loan.id===loan.id).sort((a,b)=>a.index-b.index);
    const payments=[...loan.payments].sort((a,b)=>a.date.localeCompare(b.date)||(a.createdAt??0)-(b.createdAt??0));
    const paidDates=[];
    let paid=0,completed=0;
    for (const payment of payments) {
      if (isInterestRenewal(payment)) continue;
      paid+=payment.amount;
      while (completed<loan.count&&paid>=loan.amount*(completed+1)) paidDates[completed++]=payment.date;
    }
    lines.push('',`Préstamo N.º ${index+1} (${frequencyNames[loan.frequency]}):`);
    if (loan.refinance) lines.push(`Refinanciamiento: saldo anterior compensado ${money(loan.refinance.settled)}; importe transferido ${money(loan.refinance.disbursed)}; nuevo préstamo ${money(loan.principal)}.`);
    const settlement=payments.find(isRefinanceSettlement);
    if (settlement) lines.push(`El saldo final de ${money(settlement.amount)} se compensó con el nuevo préstamo; no fue un pago adicional en efectivo.`);
    if (paidDates.length) {
      lines.push('Cuotas pagadas:');
      for (const part of parts.filter(item=>item.left===0)) {
        lines.push(`- Cuota ${part.index+1}: ${money(part.amount)}, pagada el ${dateFormat(paidDates[part.index])}.`);
      }
    }
    const pending=parts.filter(item=>item.left>0);
    if (pending.length) {
      lines.push('Cuotas pendientes:');
      for (const part of pending) {
        const partial=part.left<part.amount?` (abonado ${money(part.amount-part.left)})`:'';
        lines.push(`- Cuota ${part.index+1}: vence ${dateFormat(part.date)}, pendiente ${money(part.left)}${partial}.`);
      }
    }
    lines.push(`Saldo pendiente del préstamo: ${money(remaining(loan))}.`);
  }
  return lines.join('\n');
}

export default function App() {
  const server = window.__PRESTAMOS_BOOTSTRAP__;
  const [data,setData] = useState(initialData);
  const [route,setRoute] = useState(() => location.hash.slice(1) || 'panel');
  const [isMobile,setIsMobile] = useState(() => window.matchMedia('(max-width: 900px)').matches);
  const [menuOpen,setMenuOpen] = useState(() => !window.matchMedia('(max-width: 900px)').matches);
  const [notice,setNotice] = useState(data ? '' : 'Restaura una copia válida antes de registrar movimientos.');
  const noticeTimer = useRef();
  const revision = useRef(server?.revision ?? 0);
  const stored = useRef(server ? null : localStorage.getItem(key));
  const busy = useRef(false);
  const [saving,setSaving] = useState(false);
  const [cashAmount,setCashAmount] = useState('');
  const [cashDescription,setCashDescription] = useState('');
  const [cashHistory,setCashHistory] = useState(false);
  const [cashMovementForm,setCashMovementForm] = useState(null);
  const [chartYear,setChartYear] = useState(() => Number(today().slice(0,4)));
  const [rate,setRate] = useState(() => (data?.monthlyRate ?? 0) / 100);
  const [clientSearch,setClientSearch] = useState('');
  const [clientForm,setClientForm] = useState(null);
  const clientFormElement = useRef(null);
  const clientNameInput = useRef(null);
  const [showClientPassword,setShowClientPassword] = useState(false);
  const [savedClientAccess,setSavedClientAccess] = useState(null);
  const [clientPasswords,setClientPasswords] = useState(null);
  const [managedClient,setManagedClient] = useState(null);
  const [loanForm,setLoanForm] = useState(initialLoan);
  const [managingLoanRequest,setManagingLoanRequest] = useState(null);
  const [editingLoan,setEditingLoan] = useState(null);
  const [loanVoucher,setLoanVoucher] = useState(null);
  const [loanVoucherError,setLoanVoucherError] = useState('');
  const [analyzingLoanVoucher,setAnalyzingLoanVoucher] = useState(false);
  const loanVoucherInput = useRef(null);
  const [paymentForm,setPaymentForm] = useState(initialPayment);
  const paymentFormElement = useRef(null);
  const paymentAmountInput = useRef(null);
  const [paymentText,setPaymentText] = useState('');
  const [editingPayment,setEditingPayment] = useState(null);
  const [scheduleFilter,setScheduleFilter] = useState('today');
  const [recentPaymentsPeriod,setRecentPaymentsPeriod] = useState('today');
  const [paymentRangeStart,setPaymentRangeStart] = useState(today);
  const [paymentRangeEnd,setPaymentRangeEnd] = useState(today);
  const [proofs,setProofs] = useState([]);
  const [loanRequests,setLoanRequests] = useState(null);
  const [pendingRequestCount,setPendingRequestCount] = useState(null);
  const [requestCountRevision,setRequestCountRevision] = useState(0);
  const [loanRequestsError,setLoanRequestsError] = useState('');
  const [reviewingRequestId,setReviewingRequestId] = useState(null);
  const [deletingRequestId,setDeletingRequestId] = useState(null);
  const [analyzingProofId,setAnalyzingProofId] = useState(null);
  const [deletingProofId,setDeletingProofId] = useState(null);
  const [proofConfirm,setProofConfirm] = useState(null);
  const [expenseMonth,setExpenseMonth] = useState(() => today().slice(0,7));
  const [expenseForm,setExpenseForm] = useState(null);
  const [incomeForm,setIncomeForm] = useState(null);
  const [payingExpense,setPayingExpense] = useState(null);
  const expenseFormElement = useRef(null);
  const expenseNameInput = useRef(null);
  const incomeFormElement = useRef(null);
  const incomeAmountInput = useRef(null);

  useEffect(() => { const change = () => setRoute(location.hash.slice(1) || 'panel'); window.addEventListener('hashchange',change); return () => window.removeEventListener('hashchange',change); }, []);
  useEffect(() => {
    const media=window.matchMedia('(max-width: 900px)');
    const change=event=>{setIsMobile(event.matches);setMenuOpen(!event.matches);};
    media.addEventListener('change',change);
    return () => media.removeEventListener('change',change);
  },[]);
  useEffect(() => {
    if (!(isMobile&&menuOpen)) return;
    const previous=document.body.style.overflow;
    document.body.style.overflow='hidden';
    const escape=event=>{if(event.key==='Escape') setMenuOpen(false);};
    window.addEventListener('keydown',escape);
    return ()=>{document.body.style.overflow=previous;window.removeEventListener('keydown',escape);};
  },[isMobile,menuOpen]);
  useEffect(() => () => clearTimeout(noticeTimer.current), []);
  useEffect(() => {
    if (!server) return;
    const controller = new AbortController();
    let loading = false;
    const refresh = async () => {
      if (loading || document.visibilityState === 'hidden') return;
      loading = true;
      try {
        const response = await fetch('clientes-admin.php?action=loan-request-count', {
          cache:'no-store', signal:controller.signal,
        });
        if (!response.ok) throw new Error();
        const result = await response.json();
        if (!controller.signal.aborted && Number.isSafeInteger(result.pending) && result.pending >= 0) {
          setPendingRequestCount(result.pending);
        }
      } catch { /* Keep the last known count when the connection is interrupted. */ }
      finally { loading = false; }
    };
    refresh();
    const timer = setInterval(refresh, 15000);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      controller.abort();
      clearInterval(timer);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [server, route, requestCountRevision]);
  useEffect(() => {
    if (!server || route!=='comprobantes') return;
    fetch('clientes-admin.php?action=list')
      .then(response => { if (!response.ok) throw new Error(); return response.json(); })
      .then(setProofs)
      .catch(() => flash('No se pudieron cargar los comprobantes.'));
  },[route,server]);
  useEffect(() => {
    if (!server || route!=='solicitudes') return;
    let active=true;
    setLoanRequests(null);
    setLoanRequestsError('');
    fetch('clientes-admin.php?action=loan-requests')
      .then(async response => {if (!response.ok) throw new Error(); return response.json();})
      .then(rows => {if (active) setLoanRequests(rows);})
      .catch(() => {if (active) setLoanRequestsError('No se pudieron cargar las solicitudes. Comprueba la tabla y su columna frecuencia.');});
    return () => {active=false;};
  },[route,server]);
  useEffect(() => {
    if (!server || route!=='clientes') return;
    fetch('clientes-admin.php?action=access-list')
      .then(response => { if (!response.ok) throw new Error(); return response.json(); })
      .then(rows => {
        const passwords=Object.fromEntries(rows.map(row=>[row.dni,row.clave]));
        setClientPasswords(passwords);
        setClientForm(form=>{
          if (!form?.previous || form.passwordTouched) return form;
          const currentPassword=passwords[form.dni];
          return currentPassword?{...form,password:currentPassword,originalPassword:currentPassword}:form;
        });
      })
      .catch(() => {setClientPasswords(null);flash('No se pudieron mostrar las claves. Revisa la migración y la clave privada del servidor.');});
  },[route,server]);
  function flash(message) {
    clearTimeout(noticeTimer.current);
    setNotice(message);
    if (message) noticeTimer.current = setTimeout(() => setNotice(''),5000);
  }
  async function reviewLoanRequest(request,status) {
    if (status==='atendida' && !confirm('¿Ya registraste y verificaste la operación en el sistema? Marcar la solicitud no modifica préstamos ni caja.')) return;
    if (status==='rechazada' && !confirm('¿Rechazar esta solicitud?')) return;
    setReviewingRequestId(Number(request.id));
    try {
      const response=await fetch('clientes-admin.php?action=review-loan-request',{
        method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':server.token},
        body:JSON.stringify({id:Number(request.id),estado:status}),
      });
      const result=await response.json();
      if (!response.ok) throw new Error(result.error||'No se pudo actualizar la solicitud.');
      setLoanRequests(items=>items.map(item=>item.id===request.id?{...item,estado:status}:item));
      setRequestCountRevision(value=>value+1);
      flash(status==='atendida'?'Solicitud marcada como gestionada.':'Solicitud rechazada.');
    } catch (error) {flash(error.message);}
    finally {setReviewingRequestId(null);}
  }
  async function deleteLoanRequest(request) {
    if (request.estado!=='rechazada' || deletingRequestId!==null || reviewingRequestId!==null) return;
    if (!confirm('¿Eliminar definitivamente esta solicitud rechazada? Desaparecerá también del historial del cliente y se borrará el QR adjunto a esta solicitud. Esta acción no se puede deshacer.')) return;
    setDeletingRequestId(Number(request.id));
    try {
      const response=await fetch('clientes-admin.php?action=delete-loan-request',{
        method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':server.token},
        body:JSON.stringify({id:Number(request.id)}),
      });
      const result=await response.json().catch(()=>null);
      if (!response.ok) throw new Error(result?.error||'No se pudo eliminar la solicitud. Inténtalo de nuevo.');
      setLoanRequests(items=>items.filter(item=>Number(item.id)!==Number(request.id)));
      flash('Solicitud rechazada eliminada.');
    } catch (error) {flash(error.message);}
    finally {setDeletingRequestId(null);}
  }
  async function reviewProof(proof,status) {
    try {
      const response=await fetch('clientes-admin.php?action=review',{
        method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':server.token},
        body:JSON.stringify({id:Number(proof.id),estado:status})
      });
      if (!response.ok) throw new Error();
      setProofs(items=>items.map(item=>item.id===proof.id?{...item,estado:status}:item));
      flash(status==='verificado'?'Comprobante verificado. Registra el abono en Pagos tras comprobar la operación.':'Comprobante rechazado.');
    } catch { flash('No se pudo actualizar el comprobante. Actualiza la página.'); }
  }
  async function deleteProof(proof) {
    if (proof.estado!=='rechazado' || deletingProofId!==null || saving) return;
    if (!confirm('¿Eliminar definitivamente esta captura rechazada? Se eliminará también de los comprobantes enviados del cliente. Esta acción no se puede deshacer.')) return;
    setDeletingProofId(Number(proof.id));
    try {
      const response=await fetch('clientes-admin.php?action=delete-proof',{
        method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':server.token},
        body:JSON.stringify({id:Number(proof.id)}),
      });
      const result=await response.json().catch(()=>null);
      if (!response.ok) throw new Error(result?.error||'No se pudo eliminar la captura. Inténtalo de nuevo.');
      setProofs(items=>items.filter(item=>item.id!==proof.id));
      flash('Captura rechazada eliminada.');
    } catch (error) {flash(error.message);}
    finally {setDeletingProofId(null);}
  }
  function openProofConfirm(proof,analysis=null) {
    setProofConfirm({
      id:Number(proof.id), proof, analysis,
      amount:analysis?.amount??(Number(proof.monto_centimos)/100).toFixed(2),
      date:analysis?.date??today(),
      receipt:analysis?.receipt??'',
      sender:analysis?.sender??'',
      method:analysis?.is_plin?'plin':'yape',
      checked:false,
    });
  }
  async function analyzeProof(proof) {
    setAnalyzingProofId(Number(proof.id));
    try {
      const response=await fetch('clientes-admin.php?action=analyze',{
        method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':server.token},
        body:JSON.stringify({id:Number(proof.id)})
      });
      const result=await response.json();
      if (!response.ok) throw new Error(result.error||'No se pudo analizar la imagen.');
      openProofConfirm(proof,result);
    } catch (error) { flash(error.message); }
    finally { setAnalyzingProofId(null); }
  }
  async function confirmProofPayment() {
    if (!proofConfirm?.checked) return flash('Confirma primero que el dinero aparece en tus movimientos de la cuenta receptora.');
    const amount=cents(proofConfirm.amount);
    if (!Number.isSafeInteger(amount)||amount<1) return flash('Escribe un monto válido.');
    if (!validDate(proofConfirm.date)||proofConfirm.date>today()) return flash('Revisa la fecha del pago.');
    if (busy.current) return flash('Hay un guardado en curso.');
    busy.current=true; setSaving(true);
    try {
      const response=await fetch('clientes-admin.php?action=confirm-payment',{
        method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':server.token},
        body:JSON.stringify({id:proofConfirm.id,monto_centimos:amount,fecha:proofConfirm.date,
          recibo:proofConfirm.receipt.trim(),remitente:proofConfirm.sender.trim(),medio:proofConfirm.method})
      });
      const result=await response.json();
      if (!response.ok) throw new Error(result.error||'No se pudo registrar el abono.');
      if (!valid(result.data)) throw new Error('El servidor guardó el abono, pero la respuesta no se pudo mostrar. Recarga la página.');
      revision.current=result.revision;
      setData(withFriends(result.data));
      setProofs(items=>items.map(item=>Number(item.id)===proofConfirm.id?{...item,estado:'verificado'}:item));
      setProofConfirm(null);
      flash(proofConfirm.proof.tipo_pago==='interest-renewal'
        ? 'Interés registrado, préstamo renovado y comprobante verificado.'
        : 'Abono registrado y comprobante verificado.');
    } catch (error) { flash(error.message); }
    finally { busy.current=false; setSaving(false); }
  }
  async function commit(next, message, restore=false, clientAccess=null, disbursementVoucher=null, loanRequestId=null) {
    if ((!data && !restore) || busy.current) { flash('Hay un guardado en curso o el registro no está disponible.'); return false; }
    if (!valid(next)) { flash('El registro contiene datos inválidos.'); return false; }
    busy.current = true; setSaving(true);
    let savedAccessNotice = null;
    let managedRequestId = null;
    try {
      if (server) {
        const response = await fetch('?api=1', {method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':server.token},body:JSON.stringify({revision:revision.current,data:next,restore,...(clientAccess?{client_access:clientAccess}:{}),...(disbursementVoucher?{disbursement_voucher:disbursementVoucher}:{}),...(loanRequestId!==null?{loan_request_id:loanRequestId}:{})})});
        if (response.status === 409) { const detail=await response.json().catch(()=>null);flash(detail?.error||'Hubo cambios en otro dispositivo. Recarga y vuelve a introducir el movimiento.'); return false; }
        if (response.status === 401) { flash('La sesión terminó. Recarga para volver a ingresar.'); return false; }
        if (!response.ok) {
          const detail=await response.json().catch(()=>null);
          throw new Error(detail?.error||'No se pudo guardar');
        }
        const saved=await response.json();
        revision.current = saved.revision;
        savedAccessNotice = saved.accessNotice ?? null;
        managedRequestId = saved.managedRequestId ?? null;
        if (managedRequestId !== null) {
          setLoanRequests(items=>items?.map(item=>Number(item.id)===Number(managedRequestId)?{...item,estado:'atendida'}:item)??items);
          setRequestCountRevision(value=>value+1);
        }
        if (saved.accessSecret && clientAccess) {
          next={...next,friends:next.friends.map(friend=>friend.person===clientAccess.person?{...friend,accessSecret:saved.accessSecret}:friend)};
        }
      } else {
        if (localStorage.getItem(key)!==stored.current) {flash('El registro cambió en otra pestaña. Recarga esta página antes de guardar.');return false;}
        stored.current=JSON.stringify(next);
        localStorage.setItem(key,stored.current);
      }
      setData(withFriends(next));
      flash(clientAccess && server
        ? message + (savedAccessNotice === 'queued' ? ' Datos de acceso preparados para WhatsApp.' : ' No se preparó el WhatsApp de acceso; revisa la configuración y autorización.')
        : message + (managedRequestId !== null ? ' Solicitud marcada como gestionada.' : ''));
      return true;
    } catch (error) { flash(error.message&&error.message!=='No se pudo guardar'?error.message:'No se pudo confirmar el guardado. Recarga para comprobar si quedó registrado.'); return false; }
    finally { busy.current=false; setSaving(false); }
  }
  const selectedPaymentLoan = data?.loans.find(loan=>loan.id===paymentForm.loanId);
  const refinanceOptions = (data?.loans??[]).filter(loan=>loan.person===loanForm.person&&remaining(loan)>0);
  const selectedRefinanceLoan = refinanceOptions.find(loan=>loan.id===loanForm.refinanceLoanId);
  const refinanceBalance = selectedRefinanceLoan ? remaining(selectedRefinanceLoan) : 0;
  const transferAmount = cents(loanForm.principal)-refinanceBalance;
  const current = today();
  const weekEnd = datePlusDays(current,6);
  const loans = data?.loans ?? [];
  const friends = data?.friends ?? [];
  const clientBalances = useMemo(() => {
    const totals = new Map();
    for (const loan of data?.loans ?? []) {
      totals.set(loan.person, (totals.get(loan.person) ?? 0) + remaining(loan));
    }
    return totals;
  }, [data]);
  const proofClient = proofConfirm ? friends.find(friend=>friend.dni===proofConfirm.proof.dni) : null;
  const schedule = useMemo(() => data ? installmentsOf(data) : [],[data]);
  const payments = useMemo(() => data ? paymentsOf(data) : [],[data]);
  const paymentPeriodStart = recentPaymentsPeriod==='range' ? paymentRangeStart
    : recentPaymentsPeriod==='week'
    ? datePlusDays(current,-((new Date(`${current}T12:00:00Z`).getUTCDay()+6)%7))
    : recentPaymentsPeriod==='month' ? `${current.slice(0,7)}-01`
    : recentPaymentsPeriod==='year' ? `${current.slice(0,4)}-01-01` : current;
  const paymentPeriodEnd = recentPaymentsPeriod==='range' ? paymentRangeEnd : current;
  const paymentRangeValid = recentPaymentsPeriod!=='range' || (validDate(paymentRangeStart)&&validDate(paymentRangeEnd)&&paymentRangeStart<=paymentRangeEnd);
  const recentPayments = paymentRangeValid ? payments.filter(row=>!isRefinanceSettlement(row.payment)&&row.payment.date>=paymentPeriodStart&&row.payment.date<=paymentPeriodEnd) : [];
  const settledClients = useMemo(() => data ? paidOffClients(data) : [],[data]);
  const newLoans = loans.filter(loan => loan.type === 'new');
  const chartYears = [...new Set([Number(current.slice(0,4)), ...newLoans.filter(loan=>validDate(loan.issued)).map(loan=>Number(loan.issued.slice(0,4))), ...newLoans.flatMap(loan=>loan.payments.filter(isInterestRenewal).map(payment=>Number(payment.date.slice(0,4))))])].sort((a,b)=>b-a);
  const monthlyLoans = useMemo(() => monthlyLoanTotals(loans,chartYear),[loans,chartYear]);
  const recovered = sum(newLoans,loan => loanBalanceBreakdown(loan).capitalCollected);
  const totalPorCobrar = data ? opening(data) + sum(loans,remaining) : 0;
  const balances = data ? portfolioBreakdown(data) : {capitalPending:0,interestPending:0,interestCollected:0};
  const overdue = schedule.filter(item => item.left && item.date < current);
  const payable = loans.map((loan,index) => ({loan,label:loanLabel(loan,index)}))
    .filter(option => remaining(option.loan)>0 || editingPayment?.loan.id===option.loan.id);

  function changeLoan(field,value) {
    if (['principal','refinanceLoanId','person'].includes(field) && loanVoucher) {setLoanVoucher(null);setLoanVoucherError('El importe a transferir cambió. Adjunta nuevamente el comprobante.');}
    setLoanForm(previous => {
      const next = {...previous,[field]:value,...(field==='person'?{refinanceLoanId:''}:{})};
      if (!editingLoan && field==='frequency' && next.type==='new') next.count=String({week:4,fortnight:2,month:1}[value]);
      if (!editingLoan && ['frequency','issued'].includes(field)) next.first=firstDue(next.issued,next.frequency);
      if (['principal','frequency','count'].includes(field) && next.type==='new') {
        const principal=cents(next.principal), count=Number(next.count), rate=editingLoan?.monthlyRate ?? data?.monthlyRate ?? 0;
        next.amount=principal>0 && count>=1 && count<=120 ? (installmentWithInterest(principal,next.frequency,count,rate)/100).toFixed(2) : '';
      }
      return next;
    });
  }
  function resetLoan() { setManagingLoanRequest(null);setEditingLoan(null); setLoanForm(initialLoan());setLoanVoucher(null);setLoanVoucherError(''); }
  function startLoanRequest(request) {
    if (request.estado!=='pendiente') return;
    const client=friends.find(friend=>friend.dni===request.dni&&friend.person===request.nombre_cliente);
    const old=loans.find(loan=>loan.id===request.prestamo_id&&loan.person===client?.person&&remaining(loan)>0);
    const refinancing=request.tipo==='refinanciar';
    const principal=Number(request.monto_centimos);
    const frequency=request.frecuencia;
    if (!client || !['nuevo','refinanciar'].includes(request.tipo)
      || !Number.isSafeInteger(principal) || principal<=0 || (refinancing&&(!old||principal<=remaining(old)))
      || !['week','month'].includes(frequency)) return flash('El saldo o las condiciones cambiaron. Revisa la solicitud antes de registrarla.');
    const count=frequency==='week'?4:1;
    const amount=installmentWithInterest(principal,frequency,count,data.monthlyRate??0);
    setEditingLoan(null);setLoanVoucher(null);setLoanVoucherError('');
    setManagingLoanRequest(request);setManagedClient(null);
    setLoanForm({...initialLoan(),person:client.person,principal:String(principal/100),refinanceLoanId:refinancing?old.id:'',
      frequency,count:String(count),amount:String(amount/100),issued:current,first:firstDue(current,frequency)});
    location.hash='nuevo';
  }
  function openLoan(loan) {
    if (loan.refinance || loan.payments.some(isRefinanceSettlement)) return flash('Los datos de un préstamo vinculado a un refinanciamiento no se pueden editar por separado.');
    if (loan.payments.some(isInterestRenewal)) return flash('Para editar las condiciones, elimina primero los pagos posteriores y las renovaciones desde el más reciente.');
    setManagingLoanRequest(null);setLoanVoucher(null);setLoanVoucherError('');
    setEditingLoan(loan);
    setLoanForm({person:loan.person,type:loan.type,principal:String((loan.type==='new'?loan.principal:loan.originalPrincipal??0)/100),refinanceLoanId:'',issued:loan.issued??'',frequency:loan.frequency,count:String(loan.count),amount:String(loan.amount/100),first:loan.first});
    setManagedClient(null); location.hash='nuevo';
  }
  async function analyzeDisbursementVoucher(event) {
    const file=event.target.files?.[0];
    event.target.value='';
    if (!file) return;
    const amount=transferAmount;
    if (!server) return flash('Adjunta el comprobante desde la versión web del sistema.');
    if (!Number.isSafeInteger(amount)||amount<1) return flash('El monto nuevo debe superar el saldo anterior para adjuntar el comprobante.');
    if ((file.type && !['image/jpeg','image/jpg','image/png','image/webp'].includes(file.type))||file.size<1||file.size>4000000) return flash('Adjunta una imagen JPG, PNG o WEBP de hasta 4 MB.');
    setLoanVoucher(null);setLoanVoucherError('');setAnalyzingLoanVoucher(true);
    try {
      const body=new FormData();body.append('monto_centimos',String(amount));body.append('captura',file);
      const response=await fetch('clientes-admin.php?action=analyze-disbursement',{
        method:'POST',headers:{'X-CSRF-Token':server.token},body,
      });
      const result=await response.json();
      if (!response.ok) throw new Error(result.error||'No se pudo analizar el comprobante.');
      setLoanVoucher({...result,fileName:file.name});
    } catch (error) {setLoanVoucherError(error.message);flash(error.message);}
    finally {setAnalyzingLoanVoucher(false);}
  }
  async function saveLoan(event) {
    event.preventDefault();
    const editing=loans.find(loan => loan.id===editingLoan?.id);
    if (editingLoan && !editing) return flash('El préstamo ya no está disponible.');
    const type=editing?.type ?? 'new', person=editing?.person ?? loanForm.person;
    if (managingLoanRequest && (editing || person!==managingLoanRequest.nombre_cliente
      || loanForm.refinanceLoanId!==(managingLoanRequest.tipo==='refinanciar'?managingLoanRequest.prestamo_id:''))) {
      return flash('Conserva el cliente y el préstamo de la solicitud, o cancela su gestión para registrar otra operación.');
    }
    const count=Number(loanForm.count), entered=cents(loanForm.principal), amount=cents(loanForm.amount);
    const principal=type==='old'?amount*count:entered;
    const originalPrincipal=type==='old'&&entered>0?entered:undefined;
    const issued=type==='old'?'':loanForm.issued;
    if (analyzingLoanVoucher) return flash('Espera a que termine el análisis del comprobante.');
    if (loanVoucherError) return flash('Vuelve a adjuntar el comprobante o quítalo antes de guardar.');
    if (loanVoucher && (editing || type!=='new' || loanVoucher.monto_centimos!==entered-refinanceBalance)) return flash('El comprobante debe coincidir con el importe transferido. Adjunta uno nuevo.');
    if (!friends.some(friend => friend.person===person)) return flash('Selecciona un cliente registrado.');
    if (!editing && !loanForm.refinanceLoanId && loans.filter(loan => loan.person===person && remaining(loan)>0).length>=2) return flash('Este cliente ya tiene dos préstamos activos. Cancela uno antes de registrar otro.');
    if (!Number.isSafeInteger(amount)||amount<1||amount>10000000000) return flash('El monto por cuota debe estar dentro del rango permitido.');
    if (issued && editing?.payments.some(payment => payment.date < issued)) return flash('La fecha de desembolso debe ser igual o anterior a los abonos.');
    if (issued && loanForm.first < issued) return flash('La primera cuota debe vencer en la fecha de desembolso o después.');
    if (principal>10000000000) return flash('El monto excede el máximo permitido.');
    if (!editing && loanForm.refinanceLoanId && (!selectedRefinanceLoan || principal<=refinanceBalance)) return flash('Selecciona un préstamo activo y un monto nuevo mayor que su saldo pendiente.');
    if (type==='new' && principal-refinanceBalance>cash(data)+(editing?.principal??0)) return flash('La transferencia supera la caja disponible.');
    if (editing && amount*count<totalPaid(editing)) return flash('El total de cuotas debe cubrir los abonos registrados.');
    if (type==='old' && principal>opening(data)+(editing?.principal??0)) return flash('Las cuotas superan el saldo inicial por detallar.');
    if (amount*count<principal) return flash('El total de las cuotas debe cubrir el monto entregado.');
    const rate=type==='new'?(editing?.monthlyRate??data.monthlyRate??0):undefined;
    const loanId=editing?.id??crypto.randomUUID();
    const refinance=selectedRefinanceLoan&&!editing?{fromLoanId:selectedRefinanceLoan.id,settled:refinanceBalance,disbursed:principal-refinanceBalance}:null;
    const item={id:loanId,person,type,principal,amount,count,first:loanForm.first,frequency:loanForm.frequency,payments:editing?.payments??[],...(issued?{issued}:{}),...(originalPrincipal?{originalPrincipal}:{}),...(rate===undefined?{}:{monthlyRate:rate}),...(refinance?{refinance}:{})};
    const settlement=refinance?{id:crypto.randomUUID(),kind:'refinance-settlement',refinanceLoanId:loanId,amount:refinanceBalance,date:issued,createdAt:Date.now()}:null;
    const next={...data,loans:editing?loans.map(loan=>loan.id===editing.id?item:loan):[...loans.map(loan=>settlement&&loan.id===selectedRefinanceLoan.id?{...loan,payments:[...loan.payments,settlement]}:loan),item]};
    if (refinance&&!confirm(`¿Refinanciar ${loanForm.person}? Se compensarán ${money(refinanceBalance)} del préstamo N.º ${loans.indexOf(selectedRefinanceLoan)+1} y se transferirán ${money(refinance.disbursed)}. El nuevo préstamo será de ${money(principal)}.`)) return;
    if (await commit(next,editing?'Préstamo actualizado.':refinance?'Refinanciamiento registrado.':'Préstamo registrado.',false,null,loanVoucher?.token??null,managingLoanRequest?Number(managingLoanRequest.id):null)) resetLoan();
  }
  async function deleteLoan(loan) {
    if (loan.refinance) return flash('Este préstamo está vinculado a una compensación; no se puede eliminar por separado.');
    if (loan.payments.length || !confirm(`¿Eliminar este préstamo de ${loan.person}?`)) return;
    if (await commit({...data,loans:loans.filter(item=>item.id!==loan.id)},'Préstamo eliminado.')) setManagedClient(null);
  }
  async function saveClient(event) {
    event.preventDefault();
    const previous=clientForm.previous;
    const oldFriend=previous===null?null:friends.find(friend=>friend.person===previous);
    const password=clientForm.password??'';
    const contact={person:clientForm.person.trim(),dni:clientForm.dni.trim(),phone:clientForm.phone.trim(),address:clientForm.address.trim(),whatsappConsent:Boolean(clientForm.whatsappConsent)};
    if (oldFriend?.accessSecret && contact.dni===oldFriend.dni) contact.accessSecret=oldFriend.accessSecret;
    const passwordToSave=password && (password!==(clientForm.originalPassword??'') || contact.dni!==oldFriend?.dni) ? password : '';
    if (!contact.person) return flash('Escribe el nombre del cliente.');
    if (!whatsappNumber(contact.phone)) return flash('Escribe un celular peruano válido de 9 dígitos.');
    if (server && !/^\d{8}$/.test(contact.dni)) return flash('El DNI debe tener 8 dígitos.');
    if (contact.dni && !/^\d{8}$/.test(contact.dni)) return flash('El DNI debe tener 8 dígitos.');
    if (contact.dni && friends.some(friend=>friend.person!==previous&&friend.dni===contact.dni)) return flash('Ese DNI ya pertenece a otro cliente.');
    if (friends.some(friend => friend.person!==previous && normalize(friend.person)===normalize(contact.person))) return flash('Ya existe un cliente con ese nombre.');
    if (password && (!contact.dni || password.length<8 || password.length>72)) return flash('Para crear una contraseña, escribe un DNI de 8 dígitos y una clave de 8 a 72 caracteres.');
    if (server && (!oldFriend?.accessSecret || contact.dni!==oldFriend.dni) && !passwordToSave) return flash('Escribe una contraseña de al menos 8 caracteres para el acceso del cliente.');
    if (server && !contact.whatsappConsent) return flash('Marca la autorización para enviar al cliente sus datos de acceso por WhatsApp.');
    const next={...data,friends:previous===null?[...friends,contact]:friends.map(friend=>friend.person===previous?contact:friend),loans:loans.map(loan=>loan.person===previous?{...loan,person:contact.person}:loan)};
    const access=server?{dni:contact.dni,person:contact.person,previous_dni:oldFriend?.dni??'',previous_person:oldFriend?.person??'',password:passwordToSave}:null;
    if (await commit(next,previous===null?'Cliente creado.':'Cliente actualizado.',false,access)) {
      setClientForm(null);
      setShowClientPassword(false);
      setLoanForm(form=>({...form,person:contact.person}));
      if (server) {
        setClientPasswords(current=>{
          const nextPasswords={...(current??{})};
          if (oldFriend?.dni && oldFriend.dni!==contact.dni) delete nextPasswords[oldFriend.dni];
          if (passwordToSave) nextPasswords[contact.dni]=passwordToSave;
          return nextPasswords;
        });
        if (passwordToSave) setSavedClientAccess({person:contact.person,dni:contact.dni,password:passwordToSave});
      }
    }
  }
  async function deleteClient(friend) {
    if (loans.some(loan=>loan.person===friend.person)) return flash('Este cliente tiene préstamos en el historial y su ficha se debe conservar.');
    if (confirm(`¿Eliminar a ${friend.person} de la lista de clientes?`) && await commit({...data,friends:friends.filter(item=>item.person!==friend.person)},'Cliente eliminado.')) setClientForm(null);
  }
  async function authorizeAllClients() {
    const pending=friends.filter(friend=>!friend.whatsappConsent);
    if (!pending.length) return flash('Todos los clientes ya tienen la autorización marcada.');
    if (!confirm(`¿Confirmas que los ${pending.length} clientes pendientes ya aceptaron recibir avisos de préstamos y vencimientos por WhatsApp? Se enviarán recordatorios de las cuotas que venzan hoy a quienes tengan un celular válido.`)) return;
    await commit({...data,friends:friends.map(friend=>({...friend,whatsappConsent:true}))},'Autorización actualizada para todos los clientes.');
  }
  function clearPayment() {setEditingPayment(null);setPaymentForm(initialPayment());setPaymentText('');}
  function editPayment(row) {if (row.loan.payments.some(isRefinanceSettlement)) return flash('Los abonos de un préstamo refinanciado no se pueden modificar por separado.');if (row.loan.payments.slice(row.loan.payments.indexOf(row.payment)+1).some(isInterestRenewal)) return flash('Para corregir este abono, elimina primero las renovaciones posteriores.');if (isInterestRenewal(row.payment)) return flash('Para corregir una renovación, elimina primero los movimientos posteriores y esa renovación; luego vuelve a registrarla.');setEditingPayment(row);setPaymentForm({loanId:row.loan.id,amount:String(row.payment.amount/100),date:row.payment.date});setPaymentText(loanLabel(row.loan,loans.indexOf(row.loan)));location.hash='pagos';requestAnimationFrame(()=>{paymentFormElement.current?.scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'});paymentAmountInput.current?.focus({preventScroll:true});});}
  async function savePayment(event) {
    event.preventDefault();
    const loan=loans.find(item=>item.id===paymentForm.loanId);
    const selected=payable.find(option=>option.loan.id===loan?.id);
    if (!loan || selected?.label!==paymentText) return flash('Selecciona un préstamo de la lista.');
    const previous=editingPayment?.payment, amount=cents(paymentForm.amount), date=paymentForm.date;
    if (paymentForm.kind==='interest-renewal' && !previous) {
      try {
        const renewed=renewInterestLoan(loan,{id:crypto.randomUUID(),amount,date,createdAt:Date.now()});
        if (!confirm(`¿Registrar ${money(amount)} de interés y renovar? Este pago no reduce el capital. Nuevo vencimiento: ${dateFormat(renewed.payments.at(-1).nextDue)}, cuota de ${money(loan.amount)}. Las cuotas pendientes se desplazan; el saldo sigue en ${money(remaining(loan))}.`)) return;
        if (await commit({...data,loans:loans.map(item=>item===loan?renewed:item)},'Interés registrado y préstamo renovado.')) clearPayment();
      } catch (error) {flash(error.message);}
      return;
    }
    const lastRenewal=loan.payments.filter(isInterestRenewal).at(-1);
    if (lastRenewal && date<lastRenewal.date) return flash('El abono no puede ser anterior a la última renovación.');
    if (previous && !loan.payments.includes(previous)) return flash('El abono ya no está disponible.');
    if (amount<=0 || amount>remaining(loan)+(previous?.amount??0)) return flash('El monto debe ser positivo y caber en el saldo disponible para este abono.');
    if (!validDate(date)||date>current) return flash('Ingresa una fecha de recepción válida que no sea futura.');
    if (loan.issued&&date<loan.issued) return flash('La fecha del abono debe ser igual o posterior al desembolso.');
    const updated=previous?loan.payments.map(payment=>payment===previous?{...payment,amount,date}:payment):[...loan.payments,{id:crypto.randomUUID(),amount,date,createdAt:Date.now()}];
    const next={...data,loans:loans.map(item=>item===loan?{...item,payments:updated}:item)};
    if (cash(next)<0) return flash('Si reduces este abono, la caja quedaría en negativo.');
    if (await commit(next,previous?'Abono actualizado.':'Abono registrado.')) {
      if (previous) clearPayment();
      else {
        setPaymentForm(form=>({...form,loanId:'',amount:''}));
        setPaymentText('');
      }
    }
  }
  async function deletePayment(row) {
    if (row.loan.payments.some(isRefinanceSettlement)) return flash('Los abonos de un préstamo refinanciado no se pueden eliminar por separado.');
    if (row.loan.payments.slice(row.loan.payments.indexOf(row.payment)+1).some(isInterestRenewal)) return flash('Elimina primero las renovaciones posteriores a este abono.');
    if (isInterestRenewal(row.payment) && row.loan.payments.at(-1)!==row.payment) return flash('Elimina primero los movimientos posteriores a esta renovación.');
    if (!confirm(`¿Eliminar el abono de ${money(row.payment.amount)} de ${row.loan.person} del ${dateFormat(row.payment.date)}?${isInterestRenewal(row.payment)?` También se restaurará el vencimiento del ${dateFormat(row.payment.previousDue)}.`:''}`)) return;
    const next={...data,loans:loans.map(loan=>loan===row.loan?{...loan,...(isInterestRenewal(row.payment)&&row.payment.renewalMode!=='weekly-extension'?{first:row.payment.previousDue}:{}),payments:loan.payments.filter(payment=>payment!==row.payment)}:loan)};
    if (cash(next)<0) return flash('Si eliminas este abono, la caja quedaría en negativo.');
    if (await commit(next,'Abono eliminado.') && editingPayment?.payment===row.payment) clearPayment();
  }
  function closeCashHistory() {
    if (busy.current) return;
    setCashHistory(false);
    setCashMovementForm(null);
  }
  function editCashMovement(movement) {
    flash('');
    setCashMovementForm({...movement,amount:String(movement.amount/100),description:movement.description??''});
  }
  async function saveCashMovement(event) {
    event.preventDefault();
    if (!cashMovementForm || busy.current) return;
    const movement=data.cashMovements?.find(item=>item.id===cashMovementForm.id);
    if (!movement) return flash('El movimiento ya no está disponible.');
    const amount=cents(cashMovementForm.amount), description=cashMovementForm.description.trim();
    const {date,type}=cashMovementForm;
    if (!Number.isSafeInteger(amount)||amount<=0||amount>10000000000) return flash('Ingresa un monto mayor que cero dentro del rango permitido.');
    if (!description||description.length>200) return flash('Escribe una descripción de hasta 200 caracteres.');
    if (!validDate(date)||date<'1900-01-01'||date>current) return flash('Ingresa una fecha válida que no sea futura.');
    if (!['income','expense'].includes(type)) return flash('Selecciona ingreso o egreso.');
    const next={...data,cashMovements:data.cashMovements.map(item=>item.id===movement.id?{...item,amount,description,date,type}:item)};
    if (cash(next)<0) return flash('No se puede guardar: la caja quedaría en negativo.');
    if (await commit(next,'Movimiento de caja actualizado.')) setCashMovementForm(null);
  }
  async function deleteCashMovement(movement) {
    if (busy.current) return;
    if (!data.cashMovements?.some(item=>item.id===movement.id)) return flash('El movimiento ya no está disponible.');
    const next={...data,cashMovements:data.cashMovements.filter(item=>item.id!==movement.id)};
    if (cash(next)<0) return flash('No se puede eliminar: la caja quedaría en negativo.');
    if (!confirm(`¿Eliminar el ${movement.type==='income'?'ingreso':'egreso'} de ${money(movement.amount)} del ${dateFormat(movement.date)} (${movement.description||'sin descripción'})? Se recalculará el saldo de caja. Esta acción no se puede deshacer.`)) return;
    if (await commit(next,'Movimiento de caja eliminado.') && cashMovementForm?.id===movement.id) setCashMovementForm(null);
  }
  async function changeCash(type) {
    const amount=cents(cashAmount);
    if (!Number.isSafeInteger(amount)||amount<=0||amount>10000000000) return flash('Ingresa un monto mayor que cero dentro del rango permitido.');
    const description=cashDescription.trim();
    if (!description) return flash('Escribe una descripción del movimiento.');
    if (type==='expense'&&amount>cash(data)) return flash('El egreso supera la caja disponible.');
    const movement={id:crypto.randomUUID(),type,amount,date:current,description};
    if (await commit({...data,cashMovements:[...(data.cashMovements??[]),movement]},type==='income'?'Ingreso registrado.':'Egreso registrado.')) {setCashAmount('');setCashDescription('');}
  }
  async function saveRate(event) {
    event.preventDefault();
    const next={...data};
    if (rate==='') delete next.monthlyRate;
    else {next.monthlyRate=cents(rate);if (!validRate(next.monthlyRate)) return flash('Ingresa un porcentaje válido.');}
    await commit(next,'Tasa mensual guardada.');
  }
  async function restore(file) {
    if (!file) return;
    let snapshot;
    try {snapshot=JSON.parse(await file.text());} catch {return flash('La copia no contiene un registro válido.');}
    if (!valid(snapshot)) return flash('La copia no contiene un registro válido.');
    if (confirm('¿Reemplazar los datos actuales por esta copia de respaldo?')
      && await commit(withFriends(snapshot),'Copia restaurada.',true)) {
      setRate((snapshot.monthlyRate??0)/100);
      resetLoan();
      clearPayment();
    }
  }

  const expenses = data?.personalExpenses ?? [];
  const incomes = data?.personalIncomes ?? [];
  const expenseSummary = useMemo(() => monthlyExpenseSummary(expenses, expenseMonth, current), [expenses, expenseMonth, current]);
  const incomeSummary = useMemo(() => monthlyIncomeSummary(incomes, expenseMonth), [incomes, expenseMonth]);
  const monthlyBalance = incomeSummary.total - expenseSummary.spent;
  const monthlyProjected = incomeSummary.total - expenseSummary.estimatedTotal;
  const urgentExpenseCount = expenses.filter(expense => !isExpenseDone(expense) && expense.dueDate <= current).length;
  const sortedExpenses = useMemo(() => [...expenses].sort((a, b) => {
    const doneDiff = Number(isExpenseDone(a)) - Number(isExpenseDone(b));
    return doneDiff || a.dueDate.localeCompare(b.dueDate) || a.name.localeCompare(b.name, 'es');
  }), [expenses]);
  const isLoanCashSource = source => source === 'Ganancia de préstamos' || source === 'Retiro de caja préstamos';

  function openIncomeForm(income = null) {
    setExpenseForm(null);
    setIncomeForm(income ? {
      id: income.id,
      date: income.date,
      source: income.source || 'Planilla semanal',
      description: income.description ?? '',
      amount: (income.amount / 100).toFixed(2),
      fromLoanCash: Boolean(income.fromLoanCash),
    } : initialIncome());
    requestAnimationFrame(() => {
      incomeFormElement.current?.scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'});
      incomeAmountInput.current?.focus({preventScroll:true});
    });
  }
  async function saveIncome(event) {
    event.preventDefault();
    const amount = cents(incomeForm.amount);
    if (!Number.isSafeInteger(amount) || amount < 1 || amount > 10000000000) return flash('Ingresa un monto de ingreso válido mayor que cero.');
    if (!validDate(incomeForm.date)) return flash('Selecciona una fecha válida.');
    const source = incomeForm.source.trim();
    if (!source) return flash('Selecciona el origen del ingreso.');
    const description = incomeForm.description.trim();
    const existing = incomeForm.id ? incomes.find(item => item.id === incomeForm.id) : null;
    const deductLoanCash = Boolean(incomeForm.fromLoanCash) && isLoanCashSource(source);
    let nextCashMovements = [...(data.cashMovements ?? [])];
    let cashMovementId = existing?.cashMovementId;
    if (deductLoanCash) {
      const movementDesc = `Retiro personal (${source})${description ? `: ${description}` : ''}`.slice(0, 200);
      if (cashMovementId && nextCashMovements.some(m => m.id === cashMovementId)) {
        nextCashMovements = nextCashMovements.map(m => m.id === cashMovementId ? {...m, amount, date: incomeForm.date, description: movementDesc} : m);
      } else {
        cashMovementId = crypto.randomUUID();
        nextCashMovements.push({id: cashMovementId, type: 'expense', amount, date: incomeForm.date, description: movementDesc});
      }
    } else if (cashMovementId) {
      nextCashMovements = nextCashMovements.filter(m => m.id !== cashMovementId);
      cashMovementId = undefined;
    }
    const item = {
      id: existing?.id ?? crypto.randomUUID(),
      date: incomeForm.date,
      source,
      description,
      amount,
      ...(deductLoanCash ? {fromLoanCash: true, cashMovementId} : {}),
      createdAt: existing?.createdAt ?? Date.now(),
    };
    const nextIncomes = existing
      ? incomes.map(entry => entry.id === existing.id ? item : entry)
      : [...incomes, item];
    const next = {...data, personalIncomes: nextIncomes, cashMovements: nextCashMovements};
    if (cash(next) < 0) return flash('El retiro supera la caja disponible de préstamos.');
    if (await commit(next, existing ? 'Ingreso actualizado.' : 'Ingreso registrado.')) {
      setIncomeForm(null);
    }
  }
  async function deleteIncome(income) {
    const extra = income.cashMovementId ? ' También se revertirá el egreso vinculado en la caja de préstamos.' : '';
    if (!confirm(`¿Eliminar el ingreso de ${money(income.amount)} (${income.source}) del ${dateFormat(income.date)}?${extra}`)) return;
    const nextCashMovements = income.cashMovementId
      ? (data.cashMovements ?? []).filter(m => m.id !== income.cashMovementId)
      : data.cashMovements;
    const next = {
      ...data,
      personalIncomes: incomes.filter(item => item.id !== income.id),
      ...(nextCashMovements !== undefined ? {cashMovements: nextCashMovements} : {}),
    };
    await commit(next, 'Ingreso eliminado.');
  }

  function openExpenseForm(expense = null) {
    setIncomeForm(null);
    setExpenseForm(expense ? {
      id: expense.id,
      name: expense.name,
      category: expense.category || 'Servicios',
      amount: (expense.amount / 100).toFixed(2),
      frequency: expense.frequency,
      dueDate: expense.dueDate,
      notifyWhatsapp: expense.notifyWhatsapp !== false,
      notifyDaysBefore: String(expense.notifyDaysBefore ?? 1),
      notes: expense.notes ?? '',
    } : initialExpense());
    requestAnimationFrame(() => {
      expenseFormElement.current?.scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'});
      expenseNameInput.current?.focus({preventScroll:true});
    });
  }
  async function saveExpense(event) {
    event.preventDefault();
    const name = expenseForm.name.trim();
    if (!name) return flash('Escribe el nombre del gasto.');
    const amount = cents(expenseForm.amount);
    if (!Number.isSafeInteger(amount) || amount < 1 || amount > 10000000000) return flash('Ingresa un monto válido mayor que cero.');
    if (!validDate(expenseForm.dueDate)) return flash('Selecciona una fecha de vencimiento válida.');
    const notifyDaysBefore = Math.max(0, Math.min(7, Number(expenseForm.notifyDaysBefore) || 0));
    const existing = expenseForm.id ? expenses.find(item => item.id === expenseForm.id) : null;
    const item = {
      id: existing?.id ?? crypto.randomUUID(),
      name,
      category: expenseForm.category || 'Otros',
      amount,
      frequency: expenseForm.frequency,
      dueDate: expenseForm.dueDate,
      notifyWhatsapp: Boolean(expenseForm.notifyWhatsapp),
      notifyDaysBefore,
      notes: expenseForm.notes.trim(),
      payments: existing?.payments ?? [],
    };
    const nextExpenses = existing
      ? expenses.map(entry => entry.id === existing.id ? item : entry)
      : [...expenses, item];
    if (await commit({...data, personalExpenses: nextExpenses}, existing ? 'Gasto actualizado.' : 'Gasto registrado.')) {
      setExpenseForm(null);
    }
  }
  async function deleteExpense(expense) {
    if (!confirm(`¿Eliminar el gasto «${expense.name}»${expense.payments?.length ? ' y su historial de pagos' : ''}?`)) return;
    await commit({...data, personalExpenses: expenses.filter(item => item.id !== expense.id)}, 'Gasto eliminado.');
  }
  async function confirmPayExpense(event) {
    event.preventDefault();
    if (!payingExpense) return;
    const target = expenses.find(item => item.id === payingExpense.expense.id);
    if (!target) { setPayingExpense(null); return flash('El gasto ya no está disponible.'); }
    const amount = cents(payingExpense.amount);
    if (!Number.isSafeInteger(amount) || amount < 1 || amount > 10000000000) return flash('Ingresa un monto pagado válido.');
    if (!validDate(payingExpense.date)) return flash('Selecciona una fecha de pago válida.');
    try {
      const updated = registerExpensePayment(target, {
        id: crypto.randomUUID(),
        date: payingExpense.date,
        amount,
        note: payingExpense.note,
        createdAt: Date.now(),
      });
      const nextExpenses = expenses.map(item => item.id === target.id ? updated : item);
      if (await commit({...data, personalExpenses: nextExpenses}, `Pago de «${target.name}» registrado.`)) {
        setPayingExpense(null);
      }
    } catch (error) {
      flash(error.message);
    }
  }
  async function removeExpensePayment(expense, payment) {
    if (!confirm(`¿Eliminar el pago de ${money(payment.amount)} de «${expense.name}» del ${dateFormat(payment.date)}?`)) return;
    const updated = deleteExpensePayment(expense, payment.id);
    await commit({...data, personalExpenses: expenses.map(item => item.id === expense.id ? updated : item)}, 'Pago eliminado.');
  }

  return <div className={`app-shell${menuOpen?'':' menu-collapsed'}`}>
    {isMobile&&menuOpen&&<div className="menu-backdrop" onClick={()=>setMenuOpen(false)} aria-hidden="true" />}
    <aside id="main-menu" inert={!menuOpen} aria-label="Menú principal"><div className="brand"><span className="brand-mark">S/</span><span>Mis préstamos</span></div><nav>{routes.filter(([id])=>server||id!=='solicitudes').map(([id,label])=><a key={id} href={'#'+id} aria-current={route===id?'page':undefined} onClick={()=>{if(isMobile)setMenuOpen(false);}}>{label}{id==='solicitudes'&&pendingRequestCount>0&&<span className="nav-request-count" role="status" aria-label={`${pendingRequestCount} solicitudes pendientes`}>{pendingRequestCount}</span>}{id==='gastos'&&urgentExpenseCount>0&&<span className="nav-request-count" role="status" aria-label={`${urgentExpenseCount} gastos por pagar hoy o vencidos`}>{urgentExpenseCount}</span>}</a>)}</nav>
      {server&&<form method="post"><input type="hidden" name="token" value={server.token}/><button name="logout" value="1">Cerrar sesión</button></form>}</aside>
    <main><header><div className="page-heading"><button className="menu-toggle" type="button" onClick={()=>setMenuOpen(open=>!open)} aria-label={menuOpen?'Ocultar menú':'Mostrar menú'} aria-controls="main-menu" aria-expanded={menuOpen}><span aria-hidden="true">☰</span></button><h1 className={route==='panel'?'panel-title':''}>{routes.find(([id])=>id===route)?.[1]??'Panel principal'}</h1></div><time dateTime={current}>{new Intl.DateTimeFormat('es-PE',{dateStyle:'long',timeZone:'America/Lima'}).format(new Date())}</time></header>
      {notice&&<p className="notice" role="status">{notice}</p>}
      {!data ? <section><h2>Registro no disponible</h2><p>Restaura una copia válida desde Respaldo.</p><input type="file" accept=".json,application/json" onChange={event=>{restore(event.target.files[0]);event.target.value='';}} /></section> : <>
      {route==='panel'&&<>
        <div className="metrics"><Metric label="Caja disponible" value={money(cash(data))} accent/><Metric label="Por cobrar en total" value={money(totalPorCobrar)}/><Metric label="Capital prestado pendiente" value={money(balances.capitalPending)}/><Metric label="Interés pendiente de cobro" value={money(balances.interestPending)} detail={`Interés cobrado: ${money(balances.interestCollected)}`}/></div>
        <div className="dashboard-grid three"><section><h2>Ingreso / egreso de caja</h2><div className="cash-entry-row"><label>Monto (S/)<input type="number" min=".01" max="100000000" step=".01" value={cashAmount} onChange={event=>setCashAmount(event.target.value)} placeholder="0.00"/></label><label>Descripción<input type="text" maxLength="200" value={cashDescription} onChange={event=>setCashDescription(event.target.value)} placeholder="Motivo del movimiento"/></label></div><div className="buttons cash-actions"><button disabled={saving} onClick={()=>changeCash('income')}>Ingreso</button><button className="danger" disabled={saving} onClick={()=>changeCash('expense')}>Egreso</button><button className="secondary" onClick={()=>{flash('');setCashHistory(true);}}>Movimientos</button></div></section>
          <section><h2>Interés mensual</h2><form onSubmit={saveRate}><label>Tasa mensual (%)<input type="number" min="0" step=".01" value={rate} onChange={event=>setRate(event.target.value)}/></label><button disabled={saving}>Guardar tasa</button></form></section>
          <Metric label="Caja disponible + por cobrar" value={money(cash(data)+opening(data)+sum(loans,remaining))} detail="Suma de los dos saldos del panel"/></div>
        <MonthlyLoansChart rows={monthlyLoans} year={chartYear} years={chartYears} onYearChange={setChartYear}/>
        <div className="dashboard-grid"><section><h2>Próximos vencimientos</h2><Table headers={['Vence','Cliente','Préstamo','Pendiente']} rows={schedule.filter(item=>item.left&&item.date>=current&&item.date<=weekEnd).map(item=>[dateFormat(item.date),item.loan.person,item.reference,money(item.left)])} emptyText="No hay vencimientos en los próximos 7 días."/></section><section><h2>Clientes con saldo 0</h2><Table headers={['Cliente','Último pago','Acciones']} rows={settledClients.map(({friend,paidAt})=>[friend.person,dateFormat(paidAt),<button type="button" onClick={()=>setManagedClient(friend.person)}>Ver préstamos</button>])} emptyText="Todavía no hay clientes que hayan cancelado todos sus préstamos."/></section></div>
        <section><div className="section-head recent-payments-heading"><h2>Últimos pagos</h2><div className="payment-period-filter" role="group" aria-label="Período de pagos">{paymentPeriods.map(([period,label])=><button key={period} type="button" aria-pressed={recentPaymentsPeriod===period} onClick={()=>setRecentPaymentsPeriod(period)}>{label}</button>)}</div></div>
          {recentPaymentsPeriod==='range'&&<div className="payment-date-range"><label>Desde<input type="date" min="1900-01-01" max={current} value={paymentRangeStart} onChange={event=>setPaymentRangeStart(event.target.value)}/></label><label>Hasta<input type="date" min="1900-01-01" max={current} value={paymentRangeEnd} onChange={event=>setPaymentRangeEnd(event.target.value)}/></label></div>}
          {!paymentRangeValid?<p role="alert">La fecha inicial debe ser igual o anterior a la fecha final.</p>:<><p className="recent-payments-total">Total recibido · {recentPaymentsPeriod==='range'?`${dateFormat(paymentRangeStart)} al ${dateFormat(paymentRangeEnd)}`:paymentPeriods.find(([period])=>period===recentPaymentsPeriod)[1]}: <strong>{money(sum(recentPayments,row=>row.payment.amount))}</strong></p>
          <Table headers={['Fecha','Cliente','Préstamo','Abono']} rows={recentPayments.map(row=>[dateFormat(row.payment.date),row.loan.person,row.reference,money(row.payment.amount)])} emptyText="No hay pagos en este período."/></>}</section>
      </>}
      {route==='clientes'&&<section><div className="section-head"><h2>Registro de clientes</h2><div className="buttons">{friends.some(friend=>!friend.whatsappConsent)&&<button type="button" className="secondary" disabled={saving} onClick={authorizeAllClients}>Autorizar avisos a todos</button>}<button onClick={()=>{setShowClientPassword(false);setClientForm({previous:null,person:'',dni:'',phone:'',address:'',password:'',originalPassword:'',whatsappConsent:false});}}>Nuevo cliente</button></div></div>
        {clientForm&&<form ref={clientFormElement} className="client-form" onSubmit={saveClient}>
          <h3>{clientForm.previous===null?'Nuevo cliente':'Editar cliente'}</h3>
          <div className="form-grid">
            <label className="client-name">Nombre completo<input ref={clientNameInput} value={clientForm.person} required maxLength={100} onChange={event=>setClientForm(form=>({...form,person:event.target.value}))}/></label>
            <label>DNI<input type="text" inputMode="numeric" pattern="[0-9]{8}" maxLength={8} required={Boolean(server)} value={clientForm.dni} onChange={event=>setClientForm(form=>({...form,dni:event.target.value}))}/></label>
            <label>Teléfono celular<input type="tel" required maxLength={30} value={clientForm.phone} onChange={event=>setClientForm(form=>({...form,phone:event.target.value}))}/></label>
            <label>Dirección<input maxLength={200} value={clientForm.address} onChange={event=>setClientForm(form=>({...form,address:event.target.value}))}/></label>
          </div>
          <div className="password-field">
            <label htmlFor="client-password">Contraseña de acceso</label>
            <div className="password-control">
              <input id="client-password" type={showClientPassword?'text':'password'} autoComplete="new-password" minLength={8} maxLength={72} value={clientForm.password??''} disabled={!server} required={Boolean(server&&(!friends.find(friend=>friend.person===clientForm.previous)?.accessSecret||clientForm.dni.trim()!==friends.find(friend=>friend.person===clientForm.previous)?.dni))} onChange={event=>setClientForm(form=>({...form,password:event.target.value,passwordTouched:true}))}/>
              <button type="button" className="secondary" aria-label={showClientPassword?'Ocultar contraseña':'Mostrar contraseña'} aria-pressed={showClientPassword} disabled={!server} onClick={()=>setShowClientPassword(show=>!show)}>{showClientPassword?'Ocultar':'Mostrar'}</button>
            </div>
          </div>
          <p className="muted">{clientForm.previous===null?'Para dar acceso al cliente, escribe su DNI y una contraseña de al menos 8 caracteres.':'La clave actual aparece aquí si ya fue registrada con esta versión. Escribe otra para cambiarla.'}</p>
          <label className="consent-line"><input type="checkbox" required={Boolean(server)} checked={Boolean(clientForm.whatsappConsent)} onChange={event=>setClientForm(form=>({...form,whatsappConsent:event.target.checked}))}/><span>El cliente autorizó recibir sus datos de acceso y avisos de préstamos por WhatsApp</span></label>
          <div className="buttons"><button disabled={saving}>Guardar cliente</button><button type="button" className="secondary" onClick={()=>setClientForm(null)}>Cancelar</button></div>
        </form>}
        <label>Buscar clientes<input type="search" value={clientSearch} onChange={event=>setClientSearch(event.target.value)} placeholder="Nombre, DNI o teléfono"/></label>
        <Table className="clients-table" headers={['Nombre','DNI','Teléfono','Dirección','Avisos WhatsApp','Clave de acceso','Saldo pendiente','Préstamos','Acciones']} rows={friends.filter(friend=>normalize(`${friend.person} ${friend.dni} ${friend.phone}`).includes(normalize(clientSearch))).sort((a,b)=>Number((clientBalances.get(a.person)??0)===0)-Number((clientBalances.get(b.person)??0)===0)||a.person.localeCompare(b.person,'es')).map(friend=>[friend.person,friend.dni||'—',friend.phone||'—',friend.address||'—',friend.whatsappConsent?'Autorizado':'Sin autorización',<span className="client-password-cell" key={friend.person}>{!friend.dni?'—':clientPasswords===null?'No disponible':Object.prototype.hasOwnProperty.call(clientPasswords,friend.dni)?(clientPasswords[friend.dni]??'Clave anterior'):'Sin acceso'}</span>,money(clientBalances.get(friend.person)??0),<button onClick={()=>setManagedClient(friend.person)}>Ver préstamos</button>,<div className="buttons" key={friend.person}><button type="button" onClick={()=>{setShowClientPassword(false);setClientForm({...friend,previous:friend.person,password:clientPasswords?.[friend.dni]??'',originalPassword:clientPasswords?.[friend.dni]??''});requestAnimationFrame(()=>{clientFormElement.current?.scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'});clientNameInput.current?.focus({preventScroll:true});});}}>Editar</button><button className="danger-soft" onClick={()=>deleteClient(friend)}>Eliminar</button><button type="button" className="wa-button" title={whatsappNumber(friend.phone)?'Enviar información de préstamos por WhatsApp':'Agrega el teléfono del cliente'} aria-label={`WhatsApp para ${friend.person}`} disabled={!whatsappNumber(friend.phone)} onClick={()=>window.open(`https://wa.me/${whatsappNumber(friend.phone)}?text=${encodeURIComponent(clientLoansMessage(friend,loans,schedule,current))}`,'_blank','noopener,noreferrer')}/></div>])} emptyText="Todavía no hay clientes registrados."/>
      </section>}
      {route==='nuevo'&&<section><h2>{editingLoan?'Editar préstamo':selectedRefinanceLoan?'Registrar refinanciamiento':'Registrar préstamo'}</h2><form onSubmit={saveLoan}>
        {managingLoanRequest&&<div className="refinance-summary"><strong>Solicitud de {managingLoanRequest.nombre_cliente}</strong><p>Revisa las condiciones antes de guardar. La solicitud quedará gestionada al registrar el préstamo.</p><button type="button" className="secondary" disabled={saving} onClick={resetLoan}>Cancelar gestión</button></div>}
        <label>Persona<input list="loan-clients" value={loanForm.person} disabled={Boolean(editingLoan)} required placeholder="Escribe el nombre del cliente" onChange={event=>changeLoan('person',event.target.value)}/></label><datalist id="loan-clients">{friends.map(friend=><option key={friend.person} value={friend.person}/>)}</datalist>
        {!editingLoan&&loanForm.person&&refinanceOptions.length>0&&<label>Operación<select value={loanForm.refinanceLoanId} onChange={event=>changeLoan('refinanceLoanId',event.target.value)}><option value="">Préstamo nuevo</option>{refinanceOptions.map(loan=><option key={loan.id} value={loan.id}>Refinanciar préstamo N.º {loans.indexOf(loan)+1} · saldo {money(remaining(loan))}</option>)}</select></label>}
        <label>{loanForm.type==='old'?'Monto prestado originalmente (S/, opcional)':'Monto prestado (S/)'}<input type="number" min=".01" step=".01" max="100000000" required={loanForm.type==='new'} disabled={analyzingLoanVoucher} value={loanForm.principal} onChange={event=>changeLoan('principal',event.target.value)}/></label>
        {selectedRefinanceLoan&&<p className="refinance-summary">Saldo anterior que se compensará: <strong>{money(refinanceBalance)}</strong><br/>Nuevo préstamo: <strong>{money(cents(loanForm.principal)||0)}</strong><br/>Importe a transferir al cliente: <strong>{money(Math.max(0,transferAmount))}</strong>{transferAmount<=0&&<span role="alert"> El monto nuevo debe superar el saldo anterior.</span>}</p>}
        {!editingLoan&&loanForm.type==='new'&&<div className="loan-voucher-field"><input ref={loanVoucherInput} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={analyzeDisbursementVoucher}/><div className="buttons"><button type="button" className="secondary" disabled={saving||analyzingLoanVoucher||!server||transferAmount<=0} onClick={()=>loanVoucherInput.current?.click()}>Adjuntar comprobante Yape o Plin por {money(Math.max(0,transferAmount))} (opcional)</button>{(loanVoucher||loanVoucherError)&&<button type="button" className="secondary" disabled={saving} onClick={()=>{setLoanVoucher(null);setLoanVoucherError('');}}>Quitar comprobante</button>}</div>{analyzingLoanVoucher?<p role="status">La IA está comparando el monto del comprobante…</p>:loanVoucher?<p role="status">Comprobante de {loanVoucher.medio==='plin'?'Plin':'Yape'} verificado: {money(loanVoucher.monto_centimos)}. Se adjuntará al aviso si el cliente tiene WhatsApp autorizado.</p>:loanVoucherError?<p role="alert" className="voucher-warning">{loanVoucherError}</p>:null}</div>}
        {loanForm.type==='new'&&<label>Fecha de desembolso<input type="date" min="1900-01-01" max={current} required={!editingLoan||Boolean(editingLoan.issued)} value={loanForm.issued} onChange={event=>changeLoan('issued',event.target.value)}/></label>}
        <label>Frecuencia<select value={loanForm.frequency} onChange={event=>changeLoan('frequency',event.target.value)}><option value="week">Semanal</option><option value="fortnight">Quincenal</option><option value="month">Mensual</option></select></label>
        <label>{loanForm.type==='old'?'Número de cuotas pendientes':({week:'Número de semanas',fortnight:'Número de quincenas',month:'Número de meses'}[loanForm.frequency])}<input type="number" min="1" max="120" required value={loanForm.count} onChange={event=>changeLoan('count',event.target.value)}/></label>
        <label>Monto por cuota (S/)<input type="number" min=".01" step=".01" max="100000000" required value={loanForm.amount} onChange={event=>changeLoan('amount',event.target.value)}/></label>
        <label>Fecha de la primera cuota pendiente<input type="date" min="1900-01-01" max="2200-12-31" required value={loanForm.first} onChange={event=>changeLoan('first',event.target.value)}/></label>
        <p className="muted">{loanForm.amount&&loanForm.count?`Total de las cuotas: ${money(cents(loanForm.amount)*Number(loanForm.count))}`:''}</p><div className="buttons"><button disabled={saving||analyzingLoanVoucher||Boolean(loanVoucherError)||Boolean(selectedRefinanceLoan&&transferAmount<=0)}>{selectedRefinanceLoan?'Guardar refinanciamiento':'Guardar préstamo'}</button>{editingLoan&&<button type="button" className="secondary" onClick={resetLoan}>Cancelar edición</button>}</div>
      </form></section>}
      {route==='pagos'&&<section><h2>Registrar abono</h2><form ref={paymentFormElement} onSubmit={savePayment}>
        <label>Préstamo<input list="payable-loans" required disabled={Boolean(editingPayment)} value={paymentText} placeholder="Escribe el nombre o número del préstamo" onChange={event=>{setPaymentText(event.target.value);setPaymentForm(form=>({...form,loanId:payable.find(option=>option.label===event.target.value)?.loan.id??'',kind:'regular'}));}}/></label><datalist id="payable-loans">{payable.map(option=><option key={option.loan.id} value={option.label}/>)}</datalist>
        {!editingPayment&&<>
          <label>Tipo de pago<select value={paymentForm.kind??'regular'} disabled={!selectedPaymentLoan} onChange={event=>{const kind=event.target.value;setPaymentForm(form=>({...form,kind,amount:kind==='interest-renewal'?String(renewalAmount(selectedPaymentLoan)/100):''}));}}><option value="regular">Abono normal</option><option value="interest-renewal" disabled={!canRenewInterest(selectedPaymentLoan)}>Pagar solo interés y renovar {selectedPaymentLoan?.frequency==='week'?'una semana':'un mes'}</option></select></label>
          {selectedPaymentLoan&&!canRenewInterest(selectedPaymentLoan)&&<p role="status">{renewalBlockedReason(selectedPaymentLoan)}</p>}
          {selectedPaymentLoan?.type==='old'&&!canRenewInterest(selectedPaymentLoan)&&!selectedPaymentLoan.payments.length&&<button type="button" className="secondary" onClick={()=>openLoan(selectedPaymentLoan)}>Revisar datos del préstamo</button>}
        </>}
        {paymentForm.kind==='interest-renewal'&&canRenewInterest(selectedPaymentLoan)&&<p className="muted">Este pago no reduce el capital. {validDate(paymentForm.date)&&<>Nuevo vencimiento: {dateFormat(renewalDue(selectedPaymentLoan,paymentForm.date))}, cuota de {money(selectedPaymentLoan.amount)}. Saldo pendiente: {money(remaining(selectedPaymentLoan))}. {isWeeklyExtension(selectedPaymentLoan)&&'Las cuotas pendientes se desplazan una semana desde su vencimiento actual; las pagadas conservan sus fechas.'}</>}</p>}
        <label>Monto recibido (S/)<input ref={paymentAmountInput} type="number" min=".01" step=".01" max="100000000" required value={paymentForm.amount} onChange={event=>setPaymentForm(form=>({...form,amount:event.target.value}))}/></label>
        <label>Fecha de recepción<input type="date" min="1900-01-01" max={current} required value={paymentForm.date} onChange={event=>setPaymentForm(form=>({...form,date:event.target.value}))}/></label>
        <div className="buttons"><button disabled={saving||!payable.length}>{editingPayment?'Guardar cambios':paymentForm.kind==='interest-renewal'?'Guardar interés y renovar':'Guardar abono'}</button>{editingPayment&&<button type="button" className="secondary" onClick={clearPayment}>Cancelar edición</button>}</div></form>
        <p><small>Los abonos se aplican a las cuotas más antiguas primero. Puedes registrar pagos parciales o adelantados.</small></p>
        <Table headers={['Fecha','Cliente','Préstamo','Tipo','Abono','Saldo tras el abono','Recibo Yape / Plin','Acciones']} rows={payments.map(row=>[dateFormat(row.payment.date),row.loan.person,row.reference,isRefinanceSettlement(row.payment)?'Compensación por refinanciamiento':isInterestRenewal(row.payment)?`Interés y renovación hasta ${dateFormat(row.payment.nextDue)}`:'Abono',money(row.payment.amount),money(row.balance),row.payment.voucherReference||'—',isRefinanceSettlement(row.payment)?'Vinculado al nuevo préstamo':<div className="buttons" key={row.order}><button onClick={()=>editPayment(row)}>Editar</button><button className="danger-soft" onClick={()=>deletePayment(row)}>Eliminar</button></div>])} emptyText="Todavía no hay abonos registrados."/>
      </section>}
      {route==='calendario'&&<section><h2>Calendario de cuotas</h2><label>Mostrar<select value={scheduleFilter} onChange={event=>setScheduleFilter(event.target.value)}><option value="today">Vencen hoy</option><option value="pending">Pendientes</option><option value="all">Todas</option></select></label>
        <Table headers={['Vencimiento','Cliente','Préstamo','Cuota','Pendiente','Estado','WhatsApp']} rows={schedule.filter(item=>scheduleFilter==='all'||(item.left>0&&(scheduleFilter==='today'?item.date===current:item.date>current))).map(item=>[dateFormat(item.date),item.loan.person,item.reference,money(item.amount),money(item.left),!item.left?'Pagada':item.date<current?'Vencida':item.date===current?'Vence hoy':'Pendiente',<WhatsAppButton key={`${item.loan.id}-${item.index}`} item={item} data={data}/>])} emptyText="No hay cuotas para mostrar."/>
      </section>}
      {route==='comprobantes'&&<section><h2>Capturas de Yape y Plin</h2><p>Los comprobantes pendientes requieren tu revisión. Los marcados «Registrado por IA» generaron un abono a partir de la imagen; comprueba también que el dinero aparezca en los movimientos de la cuenta receptora.</p>
        <Table headers={['Fecha','Préstamo','Tipo de pago','Monto declarado','Estado','Captura','Acciones']}
          rows={proofs.map(proof=>{
            const loan=loans.find(item=>item.id===proof.prestamo_id);
            return [proof.creado,loan?loanLabel(loan,loans.indexOf(loan)):proof.prestamo_id,proof.tipo_pago==='interest-renewal'?'Interés y renovación':'Abono normal',
              money(Number(proof.monto_centimos)),proof.estado==='auto_ia'?'Registrado por IA':proof.estado,
              <a key={proof.id} href={`clientes-admin.php?action=image&id=${encodeURIComponent(proof.id)}`} target="_blank" rel="noopener noreferrer">Ver captura</a>,
              proof.estado==='pendiente'?<div className="buttons" key={proof.id}><button disabled={analyzingProofId===Number(proof.id)||saving} onClick={()=>analyzeProof(proof)}>{analyzingProofId===Number(proof.id)?'Analizando…':'Analizar voucher'}</button><button className="secondary" disabled={saving} onClick={()=>openProofConfirm(proof)}>Registrar manualmente</button><button className="danger-soft" disabled={saving} onClick={()=>reviewProof(proof,'rechazado')}>Rechazar</button></div>:proof.estado==='rechazado'?<button key={proof.id} className="danger-soft" disabled={saving||deletingProofId!==null} onClick={()=>deleteProof(proof)}>{deletingProofId===Number(proof.id)?'Eliminando…':'Eliminar'}</button>:'—'];
          })} emptyText="Todavía no hay capturas recibidas."/>
      </section>}
      {route==='solicitudes'&&<section><h2>Solicitudes de préstamos</h2><p className="muted">Pulsa Gestionar préstamo para abrir el registro con los datos de la solicitud. Revisa las condiciones y guarda el préstamo nuevo o refinanciamiento. La solicitud quedará gestionada automáticamente al guardar; en un refinanciamiento, adjunta el comprobante de la diferencia transferida.</p>
        {!server?<p>Las solicitudes están disponibles en la versión del servidor.</p>:loanRequestsError?<p role="alert">{loanRequestsError}</p>:loanRequests===null?<p role="status">Cargando solicitudes…</p>:<Table className="loan-requests-table" headers={['Fecha','Cliente','Solicitud','Monto solicitado','Depósito','Refinanciamiento','Estado','Acciones']} rows={loanRequests.map(request=>{
          const loan=loans.find(item=>item.id===request.prestamo_id);
          return [<span key="fecha">{request.creado?.slice(0,10).split('-').reverse().join('/') || '—'}<small className="loan-request-secondary">{request.creado?.slice(11,16)}</small></span>,
            <span key="cliente"><strong>{request.nombre_cliente}</strong><small className="loan-request-secondary">DNI {request.dni}</small></span>,
            <span key="tipo">{request.tipo==='nuevo'?'Nuevo préstamo':'Refinanciamiento'}<small className="loan-request-secondary">{request.frecuencia==='week'?'Semanal':request.frecuencia==='month'?'Mensual':'Frecuencia no indicada'}</small></span>,
            money(Number(request.monto_centimos)),
            <span key="deposito">{request.deposito_medio==='yape'?'Yape':request.deposito_medio==='plin'?'Plin':'No indicado'}{Number(request.tiene_qr)===1&&<small className="loan-request-secondary"><a href={`clientes-admin.php?action=request-qr&id=${encodeURIComponent(request.id)}`} target="_blank" rel="noopener noreferrer">Ver QR</a></small>}</span>,
            request.tipo==='refinanciar'?<span key="refinanciamiento">Préstamo {loan?`N.º ${loans.indexOf(loan)+1}`:request.prestamo_id||'—'}<small className="loan-request-secondary">Saldo al solicitar: {money(Number(request.saldo_descontar_centimos))}</small><small className="loan-request-secondary">Diferencia: {money(Number(request.diferencia_centimos))}</small>{loan&&<small className="loan-request-secondary">Saldo actual: {money(remaining(loan))}</small>}</span>:'—',
            request.estado==='pendiente'?'Pendiente':request.estado==='atendida'?'Gestionada':'Rechazada',
            request.estado==='pendiente'?<div className="buttons loan-request-actions" key={request.id}><button type="button" disabled={reviewingRequestId!==null||deletingRequestId!==null} onClick={()=>startLoanRequest(request)}>Gestionar préstamo</button><button type="button" className="danger-soft" disabled={reviewingRequestId!==null||deletingRequestId!==null} onClick={()=>reviewLoanRequest(request,'rechazada')}>Rechazar</button></div>:request.estado==='rechazada'?<button type="button" key={request.id} className="danger-soft" disabled={deletingRequestId!==null||reviewingRequestId!==null} onClick={()=>deleteLoanRequest(request)}>{deletingRequestId===Number(request.id)?'Eliminando…':'Eliminar'}</button>:'—'];
        })} emptyText="No hay solicitudes registradas."/>}
      </section>}
      {route==='morosidad'&&<section><h2>Morosidad</h2><p>Saldo vencido <strong>{money(sum(overdue,item=>item.left))}</strong></p><Table headers={['Cliente','Cuotas vencidas','Vencimiento más antiguo','Saldo vencido']} rows={[...overdue.reduce((groups,item)=>{const group=groups.get(item.loan.person)??{count:0,total:0,first:item.date};group.count++;group.total+=item.left;groups.set(item.loan.person,group);return groups;},new Map())].map(([person,group])=>[person,group.count,dateFormat(group.first),money(group.total)])} emptyText="No hay cuotas vencidas."/></section>}
      {route==='reportes'&&<section className="loan-list" aria-label="Detalle de préstamos">
        <div className="report-actions"><button type="button" onClick={()=>download(`reporte-prestamos-${current}.csv`,reportCsv(reportRows(loans,current)),'text/csv;charset=utf-8')}>Descargar reporte para Excel</button></div>
        <div className="metrics report-metrics"><Metric label="Ganancia pactada" value={money(sum(newLoans,loan=>loan.amount*loan.count-loan.principal+renewalInterest(loan)))}/><Metric label="Ganancia cobrada" value={money(sum(newLoans,totalPaid)-recovered)}/><Metric label="Capital recuperado" value={money(recovered)}/><Metric label="Cobros de saldos anteriores" value={money(sum(loans.filter(loan=>loan.type==='old'),totalPaid))}/></div>
        {!loans.length&&<p className="muted">Todavía no hay préstamos registrados.</p>}
        {reportLoanEntries(loans).map(({loan,number})=><details className="loan-accordion" key={loan.id}><summary><span>N.º {number} · {loan.person} · {frequencyNames[loan.frequency]} · {loan.issued?dateFormat(loan.issued):'Sin fecha de desembolso'}</span><strong>{remaining(loan)?`${money(remaining(loan))} pendiente`:'Pagado'}</strong></summary><div className="loan-accordion-body"><Table headers={['Vence','Cuota','Pendiente']} rows={schedule.filter(item=>item.loan.id===loan.id).map(item=>[dateFormat(item.date),money(item.amount),money(item.left)])} emptyText="Sin cuotas"/></div></details>)}
      </section>}
      {route==='gastos'&&<>
        <section>
          <div className="section-head">
            <div>
              <h2>Control de ingresos y gastos</h2>
              <p className="muted">Registra tus ingresos (planilla, bonos, streaming, ganancia o retiro de préstamos) y tus gastos con vencimiento. Los recordatorios automáticos se envían por WhatsApp al <strong>929 961 290</strong>.</p>
            </div>
            <div className="expense-header-controls">
              <label className="expense-month-picker">Mes<input type="month" value={expenseMonth} onChange={event=>setExpenseMonth(event.target.value || today().slice(0,7))}/></label>
              <button type="button" className="btn-excel" onClick={()=>download(`ingresos-gastos-${expenseMonth}.csv`,expensesCsv(expenses,expenseMonth,incomes),'text/csv;charset=utf-8')}>Exportar Excel</button>
            </div>
          </div>
          <div className="metrics">
            <Metric label="Ingresos del mes" value={money(incomeSummary.total)} detail={`${incomeSummary.monthIncomes.length} ingreso(s) registrado(s)`}/>
            <Metric label="Gastado en el mes" value={money(expenseSummary.spent)} detail={`Pendiente: ${money(expenseSummary.pending)}`}/>
            <Metric label="Saldo del mes" value={money(monthlyBalance)} detail={`Tras pendientes: ${money(monthlyProjected)}`} accent/>
            <Metric label="Alertas de vencimiento" value={`${expenseSummary.overdueCount + expenseSummary.dueSoonCount}`} detail={`${expenseSummary.overdueCount} vencido(s) · ${expenseSummary.dueSoonCount} próximo(s)`}/>
          </div>
        </section>
        <section>
          <div className="section-head">
            <h2>Ingresos en {expenseMonth}</h2>
            <button type="button" onClick={()=>openIncomeForm()}>Nuevo ingreso</button>
          </div>
          {incomeForm&&<form ref={incomeFormElement} className="client-form expense-form" onSubmit={saveIncome}>
            <h3>{incomeForm.id ? 'Editar ingreso' : 'Nuevo ingreso'}</h3>
            <div className="form-grid">
              <label>Origen del ingreso<select value={incomeForm.source} onChange={event=>setIncomeForm(form=>({...form,source:event.target.value,fromLoanCash:isLoanCashSource(event.target.value)?form.fromLoanCash:false}))}>{[...new Set([incomeForm.source,...incomeSources])].filter(Boolean).map(source=><option key={source} value={source}>{source}</option>)}</select></label>
              <label>Monto (S/)<input ref={incomeAmountInput} type="number" min=".01" step=".01" max="100000000" required value={incomeForm.amount} onChange={event=>setIncomeForm(form=>({...form,amount:event.target.value}))}/></label>
              <label>Fecha<input type="date" min="1900-01-01" max={current} required value={incomeForm.date} onChange={event=>setIncomeForm(form=>({...form,date:event.target.value}))}/></label>
              <label className="client-name">Descripción (opcional)<input value={incomeForm.description} maxLength={200} placeholder="Ej. Sueldo planilla, cuentas Netflix/Disney, retiro para completar Caja Piura" onChange={event=>setIncomeForm(form=>({...form,description:event.target.value}))}/></label>
            </div>
            {isLoanCashSource(incomeForm.source)&&<label className="consent-line"><input type="checkbox" checked={Boolean(incomeForm.fromLoanCash)} onChange={event=>setIncomeForm(form=>({...form,fromLoanCash:event.target.checked}))}/><span>Descontar también de la caja de préstamos (caja disponible: {money(cash(data))})</span></label>}
            <div className="buttons"><button disabled={saving}>{incomeForm.id ? 'Guardar cambios' : 'Guardar ingreso'}</button><button type="button" className="secondary" onClick={()=>setIncomeForm(null)}>Cancelar</button></div>
          </form>}
          {incomeSummary.bySource.length>0&&<div className="expense-categories income-sources-grid">
            {incomeSummary.bySource.map(({source,amount})=><div className="expense-category-card income-card" key={source}><span>{source}</span><strong>+{money(amount)}</strong></div>)}
          </div>}
          <Table className="expenses-table" headers={['Fecha','Origen','Descripción','Monto','Caja préstamos','Acciones']}
            rows={incomeSummary.monthIncomes.map(income=>[
              dateFormat(income.date),
              <strong>{income.source}</strong>,
              income.description || '—',
              <span key="amt" className="income-amount">+{money(income.amount)}</span>,
              income.fromLoanCash ? 'Descontado de caja' : 'Solo personal',
              <div className="buttons" key={income.id}>
                <button type="button" className="secondary" disabled={saving} onClick={()=>openIncomeForm(income)}>Editar</button>
                <button type="button" className="danger-soft" disabled={saving} onClick={()=>deleteIncome(income)}>Eliminar</button>
              </div>,
            ])}
            emptyText={`Todavía no hay ingresos registrados en ${expenseMonth}. Pulsa «Nuevo ingreso» para registrar planilla, bonos, ventas streaming o ganancia de préstamos.`}/>
        </section>
        <section>
          <div className="section-head">
            <h2>Gastos programados</h2>
            <button type="button" className="btn-expense" onClick={()=>openExpenseForm()}>Nuevo gasto</button>
          </div>
          {expenseForm&&<form ref={expenseFormElement} className="client-form expense-form" onSubmit={saveExpense}>
            <h3>{expenseForm.id ? 'Editar gasto' : 'Nuevo gasto'}</h3>
            <div className="form-grid">
              <label className="client-name">Nombre del gasto<input ref={expenseNameInput} value={expenseForm.name} required maxLength={120} placeholder="Ej. Luz casa Sullana, Gas Natural, Scotiabank, Colegio Adrián, Comida semanal" onChange={event=>setExpenseForm(form=>({...form,name:event.target.value}))}/></label>
              <label>Categoría<select value={expenseForm.category} onChange={event=>setExpenseForm(form=>({...form,category:event.target.value}))}>{expenseCategories.map(category=><option key={category} value={category}>{category}</option>)}</select></label>
              <label>Monto estimado (S/)<input type="number" min=".01" step=".01" max="100000000" required value={expenseForm.amount} onChange={event=>setExpenseForm(form=>({...form,amount:event.target.value}))}/></label>
              <label>Frecuencia<select value={expenseForm.frequency} onChange={event=>setExpenseForm(form=>({...form,frequency:event.target.value}))}>{Object.entries(expenseFrequencies).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
              <label>Fecha de vencimiento<input type="date" min="1900-01-01" max="2200-12-31" required value={expenseForm.dueDate} onChange={event=>setExpenseForm(form=>({...form,dueDate:event.target.value}))}/></label>
              <label>Avisar por WhatsApp (929961290)<select value={expenseForm.notifyDaysBefore} disabled={!expenseForm.notifyWhatsapp} onChange={event=>setExpenseForm(form=>({...form,notifyDaysBefore:event.target.value}))}>
                <option value="0">El mismo día del vencimiento</option>
                <option value="1">1 día antes y el mismo día</option>
                <option value="2">2 días antes y el mismo día</option>
                <option value="3">3 días antes y el mismo día</option>
              </select></label>
              <label className="client-name">Nota (opcional)<input value={expenseForm.notes} maxLength={200} placeholder="Ej. N.º de suministro, cuenta o detalle" onChange={event=>setExpenseForm(form=>({...form,notes:event.target.value}))}/></label>
            </div>
            <label className="consent-line"><input type="checkbox" checked={Boolean(expenseForm.notifyWhatsapp)} onChange={event=>setExpenseForm(form=>({...form,notifyWhatsapp:event.target.checked}))}/><span>Activar recordatorio automático al WhatsApp 929 961 290</span></label>
            <div className="buttons"><button disabled={saving}>{expenseForm.id ? 'Guardar cambios' : 'Guardar gasto'}</button><button type="button" className="secondary" onClick={()=>setExpenseForm(null)}>Cancelar</button></div>
          </form>}
          <Table className="expenses-table" headers={['Gasto','Categoría','Frecuencia','Monto','Vencimiento','Estado','WhatsApp','Acciones']}
            rows={sortedExpenses.map(expense=>{
              const done = isExpenseDone(expense);
              const diff = daysUntil(current, expense.dueDate);
              const status = done
                ? <span className="expense-badge paid">Pagado</span>
                : diff < 0
                  ? <span className="expense-badge overdue">Vencido ({Math.abs(diff)} d)</span>
                  : diff === 0
                    ? <span className="expense-badge today">Vence hoy</span>
                    : diff <= 3
                      ? <span className="expense-badge soon">En {diff} día{diff===1?'':'s'}</span>
                      : <span className="expense-badge ok">Al día</span>;
              const waInfo = expense.notifyWhatsapp === false
                ? 'Desactivado'
                : (expense.notifyDaysBefore ?? 1) === 0
                  ? 'Mismo día'
                  : `${expense.notifyDaysBefore ?? 1} d antes y hoy`;
              return [
                <span key="name"><strong>{expense.name}</strong>{expense.notes&&<small className="loan-request-secondary">{expense.notes}</small>}</span>,
                expense.category || 'Otros',
                expenseFrequencies[expense.frequency] ?? expense.frequency,
                money(expense.amount),
                dateFormat(expense.dueDate),
                status,
                waInfo,
                <div className="buttons" key={expense.id}>
                  {!done&&<button type="button" disabled={saving} onClick={()=>setPayingExpense({expense,amount:(expense.amount/100).toFixed(2),date:current,note:''})}>Marcar pagado</button>}
                  <button type="button" className="secondary" disabled={saving} onClick={()=>openExpenseForm(expense)}>Editar</button>
                  <button type="button" className="danger-soft" disabled={saving} onClick={()=>deleteExpense(expense)}>Eliminar</button>
                </div>,
              ];
            })}
            emptyText="Todavía no tienes gastos registrados. Pulsa «Nuevo gasto» para agregar luz, gas natural, Scotiabank, colegio, comida semanal, etc."/>
        </section>
        {expenseSummary.byCategory.length>0&&<section>
          <h2>Resumen por categoría ({expenseMonth})</h2>
          <div className="expense-categories">
            {expenseSummary.byCategory.map(({category,amount})=><div className="expense-category-card" key={category}><span>{category}</span><strong>{money(amount)}</strong></div>)}
          </div>
        </section>}
        <section>
          <h2>Pagos realizados en {expenseMonth}</h2>
          <Table headers={['Fecha de pago','Gasto','Categoría','Vencimiento','Monto pagado','Nota','Acciones']}
            rows={expenseSummary.monthPayments.map(({expense,payment})=>[
              dateFormat(payment.date),
              expense.name,
              expense.category || 'Otros',
              payment.dueDate ? dateFormat(payment.dueDate) : '—',
              money(payment.amount),
              payment.note || '—',
              <button key={payment.id} type="button" className="danger-soft" disabled={saving} onClick={()=>removeExpensePayment(expense,payment)}>Eliminar</button>,
            ])}
            emptyText={`No hay pagos de gastos registrados en ${expenseMonth}.`}/>
        </section>
      </>}
      </>}
    </main>
    {proofConfirm&&<div className="modal-backdrop" onClick={()=>!saving&&setProofConfirm(null)}>
      <div className="modal wide voucher-modal" role="dialog" aria-modal="true" aria-labelledby="voucher-title" onClick={event=>event.stopPropagation()}>
        <div className="section-head"><h2 id="voucher-title">Revisar pago de Yape o Plin</h2><button type="button" className="secondary" disabled={saving} onClick={()=>setProofConfirm(null)}>Cerrar</button></div>
        <p>Cliente: <strong>{proofClient?.person??proofConfirm.proof.dni}</strong> · Monto declarado: <strong>{money(Number(proofConfirm.proof.monto_centimos))}</strong></p>
        <div className="voucher-grid">
          <div><img className="voucher-image" src={'clientes-admin.php?action=image&id='+encodeURIComponent(proofConfirm.id)} alt="Captura enviada por el cliente"/></div>
          <div>
            {proofConfirm.analysis&&<div className="voucher-analysis">
              <strong>Lectura de la IA</strong>
              <p>{proofConfirm.analysis.is_plin?'Parece una constancia de Plin.':proofConfirm.analysis.is_yape?'Parece una constancia de Yape.':'No se identificó con claridad si la captura es de Yape o Plin.'}</p>
              <dl><dt>Monto</dt><dd>{proofConfirm.analysis.amount??'No legible'}</dd><dt>Enviado por</dt><dd>{proofConfirm.analysis.sender??'No legible'}</dd><dt>Recibido por</dt><dd>{proofConfirm.analysis.recipient??'No legible'}</dd><dt>Fecha y hora</dt><dd>{[proofConfirm.analysis.date,proofConfirm.analysis.time].filter(Boolean).join(' · ')||'No legible'}</dd><dt>Código o recibo</dt><dd>{proofConfirm.analysis.receipt??'No legible'}</dd></dl>
              {proofConfirm.analysis.amount&&cents(proofConfirm.analysis.amount)!==Number(proofConfirm.proof.monto_centimos)&&<p className="voucher-warning">El monto leído no coincide con el declarado por el cliente.</p>}
              {proofConfirm.analysis.sender&&proofClient?.person&&normalize(proofClient.person.split(' ')[0]).length>=3&&!normalize(proofConfirm.analysis.sender).includes(normalize(proofClient.person.split(' ')[0]))&&<p className="voucher-warning">El nombre leído no coincide con el cliente. Confirma si pagó otra persona.</p>}
              {!proofConfirm.analysis.receipt&&<p className="voucher-warning">No se leyó un código de operación. Revísalo en la cuenta receptora antes de confirmar.</p>}
            </div>}
            <label>Medio de pago<select value={proofConfirm.method} onChange={event=>setProofConfirm(form=>({...form,method:event.target.value}))}><option value="yape">Yape</option><option value="plin">Plin</option></select></label>
            <p>{proofConfirm.proof.tipo_pago==='interest-renewal'?'Este comprobante paga solo interés. Si tiene varias cuotas semanales, desplaza las pendientes siete días desde su vencimiento actual; con una cuota, renueva desde la fecha del pago. El capital se conserva.':'Este comprobante se aplicará como abono normal.'}</p>
            <label>Monto recibido (S/)<input type="number" min=".01" max="100000000" step=".01" value={proofConfirm.amount} onChange={event=>setProofConfirm(form=>({...form,amount:event.target.value}))}/></label>
            <label>Fecha del ingreso<input type="date" min="1900-01-01" max={current} value={proofConfirm.date} onChange={event=>setProofConfirm(form=>({...form,date:event.target.value}))}/></label>
            <label>Código o número de operación<input maxLength={80} value={proofConfirm.receipt} onChange={event=>setProofConfirm(form=>({...form,receipt:event.target.value}))}/></label>
            <label>Nombre que envió<input maxLength={160} value={proofConfirm.sender} onChange={event=>setProofConfirm(form=>({...form,sender:event.target.value}))}/></label>
            <label className="voucher-confirm"><input type="checkbox" checked={proofConfirm.checked} onChange={event=>setProofConfirm(form=>({...form,checked:event.target.checked}))}/><span>Confirmo que vi este ingreso en los movimientos de la cuenta receptora y revisé el monto.</span></label>
            <button type="button" disabled={saving||!proofConfirm.checked} onClick={confirmProofPayment}>{saving?'Registrando…':proofConfirm.proof.tipo_pago==='interest-renewal'?'Confirmar interés y renovar':'Confirmar ingreso y registrar abono'}</button>
          </div>
        </div>
      </div>
    </div>}
    {savedClientAccess&&<div className="modal-backdrop" onClick={()=>setSavedClientAccess(null)}>
      <div className="modal credential-modal" role="dialog" aria-modal="true" aria-labelledby="saved-access-title" onClick={event=>event.stopPropagation()}>
        <div className="section-head"><h2 id="saved-access-title">Clave de {savedClientAccess.person}</h2><button type="button" className="secondary" onClick={()=>setSavedClientAccess(null)}>Cerrar</button></div>
        <p>La clave nueva quedó guardada. Puedes copiarla para compartirla con el cliente.</p>
        <label>DNI<input readOnly value={savedClientAccess.dni} onFocus={event=>event.target.select()}/></label>
        <label>Clave de acceso<input readOnly value={savedClientAccess.password} onFocus={event=>event.target.select()}/></label>
        <button type="button" onClick={()=>navigator.clipboard.writeText('DNI: '+savedClientAccess.dni+'\nClave: '+savedClientAccess.password).then(()=>flash('Datos copiados.')).catch(()=>flash('No se pudieron copiar los datos.'))}>Copiar DNI y clave</button>
      </div>
    </div>}
    {cashHistory&&<div className="modal-backdrop" onClick={closeCashHistory}><div className="modal wide" role="dialog" aria-modal="true" aria-labelledby="cash-history-title" onClick={event=>event.stopPropagation()}>
      <div className="section-head"><h2 id="cash-history-title">Movimientos de caja</h2><button disabled={saving} onClick={closeCashHistory}>Cerrar</button></div>
      {notice&&<p role="status">{notice}</p>}
      {cashMovementForm&&<form onSubmit={saveCashMovement}>
        <h3>Editar movimiento</h3>
        <div className="form-grid">
          <label>Movimiento<select disabled={saving} value={cashMovementForm.type} onChange={event=>setCashMovementForm(form=>({...form,type:event.target.value}))}><option value="income">Ingreso</option><option value="expense">Egreso</option></select></label>
          <label>Fecha<input type="date" required min="1900-01-01" max={current} disabled={saving} value={cashMovementForm.date} onChange={event=>setCashMovementForm(form=>({...form,date:event.target.value}))}/></label>
          <label>Monto (S/)<input type="number" required min=".01" max="100000000" step=".01" disabled={saving} value={cashMovementForm.amount} onChange={event=>setCashMovementForm(form=>({...form,amount:event.target.value}))}/></label>
          <label>Descripción<input required maxLength="200" disabled={saving} value={cashMovementForm.description} onChange={event=>setCashMovementForm(form=>({...form,description:event.target.value}))}/></label>
        </div>
        <div className="buttons"><button disabled={saving}>Guardar movimiento</button><button type="button" className="secondary" disabled={saving} onClick={()=>{setCashMovementForm(null);flash('');}}>Cancelar edición</button></div>
      </form>}
      <Table headers={['Fecha','Movimiento','Monto','Descripción','Acciones']} rows={[...(data?.cashMovements??[])].reverse().map(movement=>[dateFormat(movement.date),movement.type==='income'?'Ingreso':'Egreso',(movement.type==='income'?'+':'-')+money(movement.amount),movement.description?.trim()||'—',<div className="buttons" key={movement.id}><button disabled={saving} onClick={()=>editCashMovement(movement)}>Editar</button><button className="danger-soft" disabled={saving} onClick={()=>deleteCashMovement(movement)}>Eliminar</button></div>])} emptyText="No hay movimientos de caja."/>
    </div></div>}
    {payingExpense&&<div className="modal-backdrop" onClick={()=>!saving&&setPayingExpense(null)}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="pay-expense-title" onClick={event=>event.stopPropagation()}>
        <div className="section-head"><h2 id="pay-expense-title">Registrar pago de gasto</h2><button type="button" className="secondary" disabled={saving} onClick={()=>setPayingExpense(null)}>Cerrar</button></div>
        <p><strong>{payingExpense.expense.name}</strong> · Vencimiento: {dateFormat(payingExpense.expense.dueDate)}</p>
        {payingExpense.expense.frequency!=='once'&&<p className="muted">Al guardar, el próximo vencimiento pasará automáticamente al <strong>{dateFormat(nextExpenseDue(payingExpense.expense.dueDate, payingExpense.expense.frequency))}</strong>.</p>}
        <form onSubmit={confirmPayExpense}>
          <label>Monto pagado (S/)<input type="number" min=".01" step=".01" max="100000000" required value={payingExpense.amount} onChange={event=>setPayingExpense(item=>({...item,amount:event.target.value}))}/></label>
          <label>Fecha de pago<input type="date" min="1900-01-01" max={current} required value={payingExpense.date} onChange={event=>setPayingExpense(item=>({...item,date:event.target.value}))}/></label>
          <label>Nota (opcional)<input maxLength={200} value={payingExpense.note} placeholder="Ej. Pagado con Yape / tarjeta / efectivo" onChange={event=>setPayingExpense(item=>({...item,note:event.target.value}))}/></label>
          <div className="buttons"><button disabled={saving}>Confirmar pago</button><button type="button" className="secondary" disabled={saving} onClick={()=>setPayingExpense(null)}>Cancelar</button></div>
        </form>
      </div>
    </div>}
    {managedClient&&<div className="modal-backdrop" onClick={()=>setManagedClient(null)}><div className="modal wide" onClick={event=>event.stopPropagation()}><div className="section-head"><h2>{managedClient}</h2><button onClick={()=>setManagedClient(null)}>Cerrar</button></div><button onClick={()=>{resetLoan();setLoanForm(form=>({...form,person:managedClient}));setManagedClient(null);location.hash='nuevo';}}>Nuevo préstamo</button><p>Saldo pendiente: {money(sum(loans.filter(loan=>loan.person===managedClient),remaining))}</p>{reportLoanEntries(loans).filter(({loan})=>loan.person===managedClient).map(({loan})=><article key={loan.id}><h3>{loan.person} · {frequencyNames[loan.frequency]}</h3><p>Saldo pendiente: {money(remaining(loan))} · Cuota: {money(loan.amount)}</p><div className="buttons"><button onClick={()=>openLoan(loan)}>Editar préstamo</button><button className="danger-soft" disabled={loan.payments.length>0} onClick={()=>deleteLoan(loan)}>Eliminar préstamo</button>{remaining(loan)>0&&<button onClick={()=>{const option=payable.find(item=>item.loan.id===loan.id);setPaymentText(option?.label??'');setPaymentForm({loanId:loan.id,amount:'',date:current});setManagedClient(null);location.hash='pagos';}}>Registrar abono</button>}</div><Table headers={['Vence','Cuota','Pendiente']} rows={schedule.filter(item=>item.loan.id===loan.id).map(item=>[dateFormat(item.date),money(item.amount),money(item.left)])} emptyText="Sin cuotas"/></article>)}{!loans.some(loan=>loan.person===managedClient)&&<p>Este cliente no tiene préstamos registrados.</p>}</div></div>}
  </div>;
}
