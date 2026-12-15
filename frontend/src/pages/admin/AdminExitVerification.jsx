import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, CheckCircle2, ScanLine, XCircle } from 'lucide-react';
import api from '../../api/client.js';
import PageHeader from '../../components/PageHeader.jsx';
import SlipButton from '../../components/SlipButton.jsx';
import { Alert } from '../../components/Feedback.jsx';
import { errorMessage, formatDateTime, formatMoney } from '../../utils/format.js';

const formatDuration = (minutes) => {
  if (!minutes) return '0 minutes';
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!hours) return `${rest} minutes`;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
};

const SCANNER_ID = 'exit-qr-scanner';

const cameraErrorMessage = (err) => {
  const text = `${err?.name || ''} ${err?.message || err || ''}`.toLowerCase();
  if (!window.isSecureContext) {
    return 'Camera needs a secure page. Open PARQCO on the live HTTPS website, or on localhost on this computer. You can still type the vehicle or challan number below.';
  }
  if (text.includes('notallowed') || text.includes('permission')) {
    return 'Camera permission was not allowed. Allow camera access in the browser, then press Start camera scan again. You can still type the vehicle or challan number below.';
  }
  if (text.includes('notfound') || text.includes('no camera') || text.includes('requested device not found')) {
    return 'No camera was found on this device. You can still type the vehicle or challan number below.';
  }
  if (text.includes('notreadable') || text.includes('in use') || text.includes('could not start')) {
    return 'Camera is busy or could not start. Close other apps using the camera, then try again. You can still type the vehicle or challan number below.';
  }
  return 'Camera could not start. You can still type the vehicle or challan number below.';
};

export default function AdminExitVerification() {
  const [query, setQuery] = useState('');
  const [result, setResult] = useState(null);
  const [notFound, setNotFound] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [paymentCollected, setPaymentCollected] = useState(false);
  const [checking, setChecking] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scannerStarting, setScannerStarting] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [autoExited, setAutoExited] = useState(false);
  const [autoConfirming, setAutoConfirming] = useState(false);
  const [exitSlip, setExitSlip] = useState(null);
  const [exitSlipError, setExitSlipError] = useState('');
  const scannerRef = useRef(null);
  const scanHandledRef = useRef(false);
  const autoConfirmRef = useRef(false);

  const confirmExitWith = useCallback(async (value, { paymentCollected: collected = false, auto = false } = {}) => {
    const text = String(value || '').trim();
    if (!text) return false;
    if (auto) {
      if (autoConfirmRef.current) return false;
      autoConfirmRef.current = true;
      setAutoConfirming(true);
    }
    setConfirming(true);
    setError('');
    try {
      const { data } = await api.post('/bookings/exit/confirm', {
        query: text,
        paymentCollected: collected,
      });
      setResult(data);
      setAutoExited(auto);
      const done = auto
        ? 'Exit completed automatically. Vehicle verified — exit allowed.'
        : data.message;
      setSuccess(data.slotNote ? `${done} ${data.slotNote}` : done);
      setPaymentCollected(false);
      return true;
    } catch (err) {
      if (err?.response?.data?.booking) setResult(err.response.data);
      setError(
        auto
          ? `Automatic exit could not be completed. ${errorMessage(err)} Please press Confirm exit below.`
          : errorMessage(err)
      );
      return false;
    } finally {
      setConfirming(false);
      if (auto) {
        setAutoConfirming(false);
        autoConfirmRef.current = false;
      }
    }
  }, []);

  const runVerify = useCallback(async (value, { fromScan = false } = {}) => {
    const text = String(value || '').trim();
    if (!text) return;
    setChecking(true);
    setError('');
    setSuccess('');
    setNotFound('');
    setResult(null);
    setPaymentCollected(false);
    setAutoExited(false);
    setExitSlip(null);
    setExitSlipError('');
    try {
      const { data } = await api.post('/bookings/exit/verify', { query: text });
      setResult(data);
      // One-step gate exit: a camera scan that verifies with no money due
      // completes the exit by itself. Money due, not verified, or typed
      // entry all stay two-step with the Confirm exit button.
      const noMoneyDue = Number(data?.booking?.totalDue || 0) === 0;
      if (fromScan && data?.verified && noMoneyDue && !data?.booking?.exitVerified) {
        setChecking(false);
        await confirmExitWith(text, { auto: true });
        return;
      }
    } catch (err) {
      // No booking / fake QR is a gate answer, not a system error.
      if (err?.response?.status === 404) setNotFound(errorMessage(err));
      else setError(errorMessage(err));
    } finally {
      setChecking(false);
    }
  }, [confirmExitWith]);

  const verify = (event) => {
    event.preventDefault();
    runVerify(query);
  };

  const stopScanner = useCallback(async () => {
    const scanner = scannerRef.current;
    scannerRef.current = null;
    setScanning(false);
    setScannerStarting(false);
    if (!scanner) return;
    try {
      if (scanner.isScanning) await scanner.stop();
    } catch {
      // Camera may already be stopped; clearing below still releases the view.
    }
    try {
      scanner.clear();
    } catch {
      // Nothing to clear if the scanner never started.
    }
  }, []);

  const startScanner = async () => {
    setCameraError('');
    setSuccess('');
    setError('');
    setNotFound('');
    setResult(null);
    setQuery('');
    setPaymentCollected(false);
    setAutoExited(false);
    setExitSlip(null);
    setExitSlipError('');
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setCameraError(cameraErrorMessage(new Error('insecure context')));
      return;
    }
    scanHandledRef.current = false;
    setScannerStarting(true);
    setScanning(true);
    // Wait one tick so the scanner box is on screen before the library uses it.
    await new Promise((resolve) => setTimeout(resolve, 50));
    let scanner;
    try {
      // Load the scanner library only when admin presses the camera button.
      const { Html5Qrcode } = await import('html5-qrcode');
      scanner = new Html5Qrcode(SCANNER_ID, { verbose: false });
      scannerRef.current = scanner;
      await scanner.start(
        { facingMode: 'environment' },
        { fps: 10, aspectRatio: 1.333, qrbox: (viewfinderWidth) => {
            const size = Math.max(180, Math.min(280, Math.floor(viewfinderWidth * 0.75)));
            return { width: size, height: size };
          } },
        async (decodedText) => {
          if (scanHandledRef.current) return;
          scanHandledRef.current = true;
          setQuery(decodedText);
          await stopScanner();
          runVerify(decodedText, { fromScan: true });
        },
        () => {
          // No QR in this frame yet. Keep scanning, this is normal.
        }
      );
      setScannerStarting(false);
    } catch (err) {
      scannerRef.current = null;
      setScanning(false);
      setScannerStarting(false);
      setCameraError(cameraErrorMessage(err));
    }
  };

  // Never leave the camera running when admin leaves this page.
  useEffect(() => () => {
    const scanner = scannerRef.current;
    scannerRef.current = null;
    if (scanner?.isScanning) scanner.stop().catch(() => {}).finally(() => {
      try { scanner.clear(); } catch { /* already cleared */ }
    });
  }, []);

  const confirmExit = () => confirmExitWith(query, { paymentCollected });

  const booking = result?.booking;
  const verified = Boolean(result?.verified);
  const canConfirm =
    booking && !booking.exitVerified && (verified || (result.canConfirmWithPayment && paymentCollected));

  // Once the exit is verified, load the exit slip for preview + download.
  const exitedBookingId = booking?.exitVerified ? booking.id : null;
  useEffect(() => {
    if (!exitedBookingId) return undefined;
    let cancelled = false;
    api
      .get(`/bookings/${exitedBookingId}/exit-slip`, { params: { format: 'json' } })
      .then(({ data }) => {
        if (!cancelled) setExitSlip(data.exitSlip);
      })
      .catch((err) => {
        if (!cancelled) setExitSlipError(errorMessage(err));
      });
    return () => {
      cancelled = true;
    };
  }, [exitedBookingId]);

  return (
    <>
      <PageHeader
        title="Exit verification"
        subtitle="Check the vehicle at the exit gate before it leaves."
      />
      <Alert>{error}</Alert>
      <Alert type="success">{success}</Alert>

      <section className="card">
        <div className="card__head">
          <h2>
            Vehicle check
            <small>Scan the slip QR code, or type the vehicle number / challan number.</small>
          </h2>
          <ScanLine size={26} />
        </div>

        <div className="exit-scanner">
          {!scanning ? (
            <button type="button" className="btn btn-outline" onClick={startScanner}>
              <Camera size={18} /> Start camera scan
            </button>
          ) : (
            <>
              <div id={SCANNER_ID} className="exit-scanner__view" />
              <p className="exit-scanner__status" aria-live="polite">
                {scannerStarting
                  ? 'Starting camera… allow camera access if the browser asks.'
                  : 'Point camera at the slip QR code.'}
              </p>
              <div>
                <button type="button" className="btn btn-ghost" onClick={stopScanner}>
                  Stop camera
                </button>
              </div>
            </>
          )}
          {cameraError && <Alert>{cameraError}</Alert>}
          <p className="exit-scanner__status">
            Camera scan allows exit automatically when the vehicle is verified and no money is due.
            If money is due, collect it first, then press Confirm exit.
          </p>
          {autoConfirming && (
            <p className="exit-scanner__status" aria-live="polite">
              Verified — allowing exit automatically…
            </p>
          )}
        </div>

        <form className="form exit-form" onSubmit={verify}>
          <label className="field">
            Vehicle number, challan number or scanned QR text
            <input
              className="input"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="e.g. LEA-1234 or CH-20261215-0001"
              autoComplete="off"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              inputMode="text"
              enterKeyHint="search"
            />
          </label>
          <div>
            <button type="submit" className="btn btn-primary" disabled={checking || !query.trim()}>
              {checking ? 'Checking…' : 'Verify vehicle'}
            </button>
          </div>
        </form>
      </section>

      {notFound && (
        <section className="card exit-result exit-result--bad" aria-live="polite">
          <h2><XCircle size={24} /> Not verified — exit not allowed</h2>
          <p>{notFound}</p>
        </section>
      )}

      {booking && (
        <section
          className={`card exit-result ${verified ? 'exit-result--ok' : 'exit-result--bad'}`}
          aria-live="polite"
        >
          <h2>
            {verified ? <CheckCircle2 size={24} /> : <XCircle size={24} />}
            {verified ? 'Verified — exit allowed' : 'Not verified — exit not allowed'}
          </h2>
          {result.reason && <p>{result.reason}</p>}
          {autoExited && booking.exitVerified && (
            <p>Exit completed automatically. The vehicle can leave now. Scan the next vehicle when ready.</p>
          )}

          <dl className="summary__list">
            <div><dt>Driver</dt><dd>{booking.driverName}</dd></div>
            <div><dt>Vehicle</dt><dd>{booking.vehiclePlate || '–'}</dd></div>
            <div><dt>Challan</dt><dd>{booking.challanNumber || '–'}</dd></div>
            <div>
              <dt>Slot</dt>
              <dd>{booking.slotId}{booking.zone ? ` · ${booking.zone}` : ''}</dd>
            </div>
            <div><dt>Entry (booked start)</dt><dd>{formatDateTime(booking.entryTime)}</dd></div>
            <div><dt>Booked end</dt><dd>{formatDateTime(booking.bookedEndTime)}</dd></div>
            {booking.exitTime && (
              <div><dt>Exit time</dt><dd>{formatDateTime(booking.exitTime)}</dd></div>
            )}
            <div><dt>Total parked time</dt><dd>{formatDuration(booking.parkedMinutes)}</dd></div>
            <div>
              <dt>Overstay</dt>
              <dd>{booking.overstayMinutes ? formatDuration(booking.overstayMinutes) : 'None'}</dd>
            </div>
            <div><dt>Booking amount</dt><dd>{formatMoney(booking.bookingAmount)}</dd></div>
            <div><dt>Extra charge</dt><dd>{formatMoney(booking.extraCharge)}</dd></div>
            <div><dt>Payment status</dt><dd>{booking.paymentStatus}</dd></div>
            <div className="summary__total">
              <dt>Total due at gate</dt><dd>{formatMoney(booking.totalDue)}</dd>
            </div>
          </dl>

          {result.canConfirmWithPayment && !booking.exitVerified && (
            <label className="exit-result__pay">
              <input
                type="checkbox"
                checked={paymentCollected}
                onChange={(event) => setPaymentCollected(event.target.checked)}
              />
              <span>Payment collected at gate ({formatMoney(booking.totalDue)})</span>
            </label>
          )}

          {!booking.exitVerified && (
            <div>
              <button
                type="button"
                className="btn btn-primary"
                onClick={confirmExit}
                disabled={!canConfirm || confirming}
              >
                {confirming ? 'Confirming…' : 'Confirm exit'}
              </button>
            </div>
          )}
        </section>
      )}

      {booking?.exitVerified && (
        <section className="card exit-slip-card" aria-live="polite">
          <h2>Exit slip</h2>
          <Alert>{exitSlipError}</Alert>
          {!exitSlip && !exitSlipError && <p className="muted">Preparing exit slip…</p>}
          {exitSlip && (
            <>
              <div className="challan exit-slip">
                <div className="challan__copyrow">
                  <strong>Driver Copy</strong>
                  <span className="challan__badge">Verified</span>
                </div>
                <div className="challan__header">
                  <span className="challan__logo" aria-hidden="true">P</span>
                  <span className="challan__brand">
                    <strong>PARQCO</strong>
                    <small>Smart Parking System</small>
                  </span>
                  <span className="challan__exitbadge">EXIT SLIP</span>
                </div>
                {(exitSlip.locationName || exitSlip.locationAddress) && (
                  <p className="challan__location">
                    {[exitSlip.locationName, exitSlip.locationAddress].filter(Boolean).join(', ')}
                  </p>
                )}
                {exitSlip.qrImageDataUrl && (
                  <div className="exit-slip__qr">
                    <img src={exitSlip.qrImageDataUrl} alt="Exit verification QR code" width="110" height="110" />
                    <strong className="challan__scan">EXIT VERIFIED</strong>
                  </div>
                )}
                {exitSlip.barcodeImageDataUrl && (
                  <div className="challan__barcode">
                    <img src={exitSlip.barcodeImageDataUrl} alt={`Barcode of challan ${exitSlip.challanNumber}`} />
                  </div>
                )}
                <div className="challan__number">
                  <span>Challan No.</span>
                  <strong>{exitSlip.challanNumber}</strong>
                </div>
                <dl className="challan__details">
                  {[
                    ['Driver', exitSlip.driverName],
                    ['Vehicle', exitSlip.vehiclePlate],
                    ['Slot', `${exitSlip.slotId}${exitSlip.floor ? ` (${exitSlip.floor})` : ''} · ${exitSlip.zone}`],
                    ['Entry', formatDateTime(exitSlip.entryTime)],
                    ['Booked end', formatDateTime(exitSlip.bookedEndTime)],
                    ['Exit time', exitSlip.exitTime ? formatDateTime(exitSlip.exitTime) : '-'],
                    ['Total parked', exitSlip.totalParked],
                    ['Overstay', exitSlip.overstay],
                    ['Payment', exitSlip.paymentStatus],
                  ].map(([label, value]) => (
                    <div key={label}><dt>{label}:</dt><dd>{value ?? '-'}</dd></div>
                  ))}
                </dl>
                <table className="challan__table">
                  <thead>
                    <tr><th>Particular</th><th>Amount (Rs)</th></tr>
                  </thead>
                  <tbody>
                    <tr><td>Booking amount</td><td>{Number(exitSlip.bookingAmount || 0).toFixed(2)}</td></tr>
                    <tr><td>Extra charge</td><td>{Number(exitSlip.extraCharge || 0).toFixed(2)}</td></tr>
                  </tbody>
                </table>
                <div className="challan__total">
                  <span>{exitSlip.totalLabel}</span>
                  <strong>Rs {Number(exitSlip.totalShown || 0).toFixed(2)}</strong>
                </div>
                <p className="challan__words">
                  Amount (In Words): <strong>{exitSlip.amountInWords}</strong>
                </p>
                <p className="exit-slip__balance">
                  Vehicle exit verified. Balance due: {formatMoney(exitSlip.balanceDue)}
                </p>
                {exitSlip.verifiedByName && (
                  <p className="muted small">Verified by: {exitSlip.verifiedByName}</p>
                )}
                <p className="challan__foot">Valid for booked slot only · PARQCO</p>
              </div>
              <div className="exit-slip__actions">
                <SlipButton
                  bookingId={booking.id}
                  challanNumber={exitSlip.challanNumber}
                  className="btn btn-primary"
                  label="Download exit slip (PDF)"
                  exit
                />
              </div>
              <p className="muted small">
                PDF has 4 copies: Driver, Gate, Admin and Office copy. Print on A4 landscape.
              </p>
            </>
          )}
        </section>
      )}
    </>
  );
}
