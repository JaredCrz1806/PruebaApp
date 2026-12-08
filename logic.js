// Cálculos puros. Todo el dinero se guarda en centavos (enteros).
const NECESIDADES = ['Comida', 'Transporte', 'Escuela', 'Servicios', 'Salud'];
const GUSTOS = ['Ocio', 'Ropa', 'Suscripciones', 'Otros'];

const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const fecha = s => new Date(s + 'T12:00:00');
function lunes(s) { const d = fecha(s); d.setDate(d.getDate() - (d.getDay() + 6) % 7); return iso(d); }
function sumaDias(s, n) { const d = fecha(s); d.setDate(d.getDate() + n); return iso(d); }
const suma = (a, f) => a.reduce((t, x) => t + (f(x) ? x.monto : 0), 0);

// Pendiente de una deuda, contando abonos con fecha anterior a "antesDe" (o todos)
function pendiente(deuda, movs, antesDe) {
  return Math.max(0, deuda.total - suma(movs, m => m.tipo === 'abono' && m.deudaId === deuda.id && (!antesDe || m.fecha < antesDe)));
}

function planSemanal(estado, inicio) {
  const fin = sumaDias(inicio, 6);
  const sem = estado.movs.filter(m => m.fecha >= inicio && m.fecha <= fin);
  const ingreso = suma(sem, m => m.tipo === 'ingreso');
  const c = estado.config;
  let necesidades = Math.round(ingreso * c.pNec / 100);
  let deudas = Math.round(ingreso * c.pDeu / 100);
  let ahorro = Math.round(ingreso * c.pAho / 100);
  let libre = ingreso - necesidades - deudas - ahorro;

  // Deuda total al iniciar la semana y mínimo semanal para llegar a las fechas límite
  let total = 0, minimo = 0;
  for (const d of estado.deudas) {
    const p = pendiente(d, estado.movs, inicio);
    total += p;
    if (p && d.limite) {
      const semanas = Math.max(1, Math.ceil((fecha(d.limite) - fecha(inicio)) / 6048e5));
      minimo += Math.ceil(p / semanas);
    }
  }
  // Si urge pagar más, se toma primero de "libre" y luego de "ahorro"
  let falta = Math.max(0, minimo - deudas);
  const deLibre = Math.min(falta, libre); libre -= deLibre; deudas += deLibre; falta -= deLibre;
  const deAhorro = Math.min(falta, ahorro); ahorro -= deAhorro; deudas += deAhorro; falta -= deAhorro;
  // Nunca apartar más de lo que se debe: el sobrante va a ahorro
  if (deudas > total) { ahorro += deudas - total; deudas = total; falta = 0; }

  return {
    inicio, fin, ingreso, necesidades, deudas, ahorro, libre,
    falta: ingreso ? falta : Math.max(0, minimo - suma(sem, m => m.tipo === 'abono')),
    real: {
      necesidades: suma(sem, m => m.tipo === 'gasto' && NECESIDADES.includes(m.categoria)),
      libre: suma(sem, m => m.tipo === 'gasto' && !NECESIDADES.includes(m.categoria)),
      deudas: suma(sem, m => m.tipo === 'abono'),
      ahorro: suma(sem, m => m.tipo === 'ahorro') - suma(sem, m => m.tipo === 'retiro')
    }
  };
}

function totales(movs) {
  const t = tipo => suma(movs, m => m.tipo === tipo);
  const ahorrado = t('ahorro') - t('retiro');
  return { ahorrado, disponible: t('ingreso') - t('gasto') - t('abono') - ahorrado };
}

if (typeof module !== 'undefined') module.exports = { planSemanal, totales, pendiente, lunes, sumaDias };
