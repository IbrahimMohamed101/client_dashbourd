import { QRCodeSVG } from "qrcode.react";
import type { DeliverySlip, DeliverySlipLine } from "@/lib/deliverySlip";

function Row({ label, value, ltr = false }: { label: string; value: string; ltr?: boolean }) {
  if (!value) return null;
  return (
    <p>
      <b>{label}: </b>
      <bdi dir={ltr ? "ltr" : "auto"}>{value}</bdi>
    </p>
  );
}

function Lines({ title, lines }: { title: string; lines: DeliverySlipLine[] }) {
  if (!lines.length) return null;
  return (
    <>
      <h2>{title}</h2>
      {lines.map((line, index) => (
        <div key={index} className="slip-line">
          <p className="slip-item">
            <b>{line.name}</b>
            <b dir="ltr">×{line.quantity}</b>
          </p>
          {line.details.map((detail) => (
            <p key={detail} className="slip-detail">{detail}</p>
          ))}
        </div>
      ))}
    </>
  );
}

/** Paper handed to the courier with the order. Styled by printDeliverySlip. */
export function DeliverySlipDocument({ slip }: { slip: DeliverySlip }) {
  return (
    <article className="slip" dir="rtl" lang="ar">
      <header>
        <h1>بيسك دايت — ورقة توصيل</h1>
        <p className="slip-reference" dir="ltr">{slip.reference}</p>
        <p>{slip.sourceLabel} • {slip.statusLabel}</p>
      </header>

      <section>
        <p className="slip-big">{slip.customerName}</p>
        <p className="slip-big" dir="ltr">{slip.customerPhone || "رقم الهاتف غير متاح"}</p>
        <Row label="رقم الطلب" value={slip.orderNumber} ltr />
        <Row label="التاريخ" value={slip.date} ltr />
        <Row label="وقت التوصيل" value={slip.window} ltr />
        <Row label="الدفع" value={slip.payment} />
      </section>

      <section>
        <h2>مكان التوصيل</h2>
        <p className="slip-address">{slip.address}</p>
        {slip.addressDetails.map((detail) => (
          <Row key={detail.label} label={detail.label} value={detail.value} />
        ))}
        <Row label="ملاحظات العنوان" value={slip.addressNotes} />
        {slip.locationUrl ? (
          <div className="slip-qr">
            <QRCodeSVG value={slip.locationUrl} size={96} level="M" bgColor="#ffffff" fgColor="#000000" />
            <p>امسح الكود لفتح الموقع على الخريطة</p>
          </div>
        ) : null}
      </section>

      <section>
        <p className="slip-big">عدد الأصناف: {slip.itemCount}</p>
        <Lines title="الوجبات" lines={slip.meals} />
        <Lines title="الإضافات" lines={slip.addons} />
        {slip.unnamedAddons.length ? (
          <>
            <h2>اشتراكات إضافية لم يُحدد صنفها اليوم</h2>
            {slip.unnamedAddons.map((label) => <p key={label} className="slip-line">{label}</p>)}
          </>
        ) : null}
        {slip.itemsMessage ? <p>{slip.itemsMessage}</p> : null}
      </section>

      {slip.allergies || slip.notes ? (
        <section>
          <Row label="حساسية" value={slip.allergies} />
          <Row label="ملاحظات" value={slip.notes} />
        </section>
      ) : null}
    </article>
  );
}
