"use client";

import React, { useRef, useState } from 'react';
import { api } from '@/lib/api';

interface InvoiceData {
  invoiceNo: string;
  invoiceDate: string;
  dueDate: string;
  sellerDetails: {
    business_name: string;
    gstin: string;
    pan: string;
    address: string;
    email: string;
    phone: string;
  };
  items: Array<{
    description: string;
    subtitle: string;
    hsn: string;
    qty: number;
    rate: string;
    taxableVal: number;
    cgst: number;
    sgst: number;
    amount: number;
  }>;
  summary: {
    subtotal: number;
    discount: number;
    taxableValue: number;
    cgst: number;
    sgst: number;
    roundOff: number;
    total: number;
  };
}

// Number to Words converter for Indian Rupees
function numberToWords(num: number): string {
  const a = ['','One ','Two ','Three ','Four ', 'Five ','Six ','Seven ','Eight ','Nine ','Ten ','Eleven ','Twelve ','Thirteen ','Fourteen ','Fifteen ','Sixteen ','Seventeen ','Eighteen ','Nineteen '];
  const b = ['', '', 'Twenty','Thirty','Forty','Fifty', 'Sixty','Seventy','Eighty','Ninety'];

  const numStr = num.toString();
  if (numStr.length > 9) return 'overflow';
  const n = ('000000000' + numStr).substr(-9).match(/^(\d{2})(\d{2})(\d{2})(\d{1})(\d{2})$/);
  if (!n) return ''; 
  let str = '';
  str += (n[1] != '00') ? (a[Number(n[1])] || b[Number(n[1][0])] + ' ' + a[Number(n[1][1])]) + 'Crore ' : '';
  str += (n[2] != '00') ? (a[Number(n[2])] || b[Number(n[2][0])] + ' ' + a[Number(n[2][1])]) + 'Lakh ' : '';
  str += (n[3] != '00') ? (a[Number(n[3])] || b[Number(n[3][0])] + ' ' + a[Number(n[3][1])]) + 'Thousand ' : '';
  str += (n[4] != '0') ? (a[Number(n[4])] || b[Number(n[4][0])] + ' ' + a[Number(n[4][1])]) + 'Hundred ' : '';
  str += (n[5] != '00') ? ((str != '') ? 'and ' : '') + (a[Number(n[5])] || b[Number(n[5][0])] + ' ' + a[Number(n[5][1])]) : '';
  return str.trim() ? str.trim() + ' Only' : 'Zero Only';
}

function formatDate(dateStr: string) {
  const date = new Date(dateStr);
  return date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function InvoiceGenerator({ month, onComplete }: { month: string, onComplete: () => void }) {
  const [loading, setLoading] = useState(false);
  const invoiceRef = useRef<HTMLDivElement>(null);
  const [data, setData] = useState<InvoiceData | null>(null);

  const generatePDF = async () => {
    try {
      setLoading(true);
      const res = await api.get(`/wallet/invoice-data?month=${month}`);
      setData(res.data);
      
      // Allow react to render the hidden component
      setTimeout(async () => {
        if (!invoiceRef.current) return;
        
        // Dynamically import html2pdf to avoid SSR issues
        const html2pdf = (await import('html2pdf.js')).default;
        
        const element = invoiceRef.current;
        const opt = {
          margin: 0,
          filename: `Invoice_${res.data.invoiceNo.replace(/\//g, '_')}.pdf`,
          image: { type: 'jpeg' as const, quality: 0.98 },
          html2canvas: { scale: 2, useCORS: true },
          jsPDF: { unit: 'mm', format: 'a4' }
        };
        
        await html2pdf().from(element).set(opt).save();
        setLoading(false);
        onComplete();
      }, 500);

    } catch (err) {
      console.error('Error generating invoice:', err);
      alert('Failed to generate invoice data.');
      setLoading(false);
      onComplete();
    }
  };

  React.useEffect(() => {
    generatePDF();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!data) return <div className="text-center p-4">Loading Invoice Data...</div>;

  return (
    <div style={{ position: 'absolute', top: '-9999px', left: '-9999px' }}>
      <div ref={invoiceRef} className="bg-white" style={{ width: '210mm', minHeight: '297mm', padding: '15mm', boxSizing: 'border-box', fontFamily: 'sans-serif' }}>
        
        {/* Header Section */}
        <div className="bg-[#6B7556] text-white p-6 rounded-t-[4px] flex justify-between items-start">
          <div>
            <div className="text-[32px] font-bold tracking-tight italic flex items-center">
              <span className="text-[#B5D777]">M</span>mozopost.
            </div>
            <div className="text-[10px] mt-2 text-[#E2D4B8]">by Payzed Payments Solution Private Limited</div>
          </div>
          <div className="text-right">
            <div className="text-[20px] font-bold tracking-widest uppercase">TAX INVOICE</div>
            <div className="text-[10px] text-[#E2D4B8] mt-1">Original for Recipient</div>
          </div>
        </div>

        {/* Company Info & Invoice Meta */}
        <div className="flex justify-between mt-4">
          <div className="w-[55%] text-[10px] text-[#2F3A22] leading-[1.6]">
            <div className="font-bold text-[12px] mb-1">PAYZED PAYMENTS SOLUTION PRIVATE LIMITED</div>
            <div>402, Solitaire Business Hub, Nr. Sarkhej-Gandhinagar Highway, Bodakdev,</div>
            <div>Ahmedabad, Gujarat 380054</div>
            <div className="mt-1">GSTIN: <span className="font-bold">24AALCP5369H2Z1</span> | PAN: AALCP5369H | CIN:</div>
            <div>U65999GJ2019PTC109214</div>
            <div>State: Gujarat (24) | billing@mozopost.com | +91 79 4890 2210 |</div>
            <div>www.mozopost.com</div>
          </div>
          <div className="w-[40%] text-[10px] bg-[#FAF4E6] rounded border border-[#E2D4B8] p-3 leading-[1.8]">
            <div className="flex justify-between"><span className="text-[#8A9270]">Invoice No.</span> <span className="font-bold text-[#2F3A22]">{data.invoiceNo}</span></div>
            <div className="flex justify-between"><span className="text-[#8A9270]">Invoice Date</span> <span className="font-bold text-[#2F3A22]">{formatDate(data.invoiceDate)}</span></div>
            <div className="flex justify-between"><span className="text-[#8A9270]">Due Date</span> <span className="font-bold text-[#2F3A22]">{formatDate(data.dueDate)}</span></div>
            <div className="flex justify-between"><span className="text-[#8A9270]">Place of Supply</span> <span className="font-bold text-[#2F3A22]">Gujarat (24)</span></div>
            <div className="flex justify-between"><span className="text-[#8A9270]">Reverse Charge</span> <span className="font-bold text-[#2F3A22]">No</span></div>
            <div className="flex justify-between"><span className="text-[#8A9270]">Currency</span> <span className="font-bold text-[#2F3A22]">INR (₹)</span></div>
          </div>
        </div>

        {/* Bill To & Ship To */}
        <div className="flex gap-4 mt-4">
          <div className="flex-1 border border-[#E2D4B8] rounded p-3 text-[10px] text-[#2F3A22] leading-[1.6]">
            <div className="text-[#8A9270] font-semibold text-[9px] uppercase tracking-wider mb-2">BILL TO</div>
            <div className="font-bold text-[11px] mb-1">{data.sellerDetails.business_name}</div>
            <div>{data.sellerDetails.address || '-'}</div>
            <div className="mt-1">GSTIN: <span className="font-bold">{data.sellerDetails.gstin || '-'}</span></div>
            <div>State: {data.sellerDetails.gstin ? data.sellerDetails.gstin.substring(0,2) : '-'}</div>
            <div>{data.sellerDetails.phone} | {data.sellerDetails.email}</div>
          </div>
          <div className="flex-1 border border-[#E2D4B8] rounded p-3 text-[10px] text-[#2F3A22] leading-[1.6]">
            <div className="text-[#8A9270] font-semibold text-[9px] uppercase tracking-wider mb-2">SHIP TO</div>
            <div className="font-bold text-[11px] mb-1">{data.sellerDetails.business_name}</div>
            <div>Same as billing address</div>
          </div>
        </div>

        {/* Line Items Table */}
        <div className="mt-4 border border-[#E2D4B8] rounded overflow-hidden">
          <table className="w-full text-[9px] text-[#2F3A22]">
            <thead>
              <tr className="bg-[#6B7556] text-white">
                <th className="p-2 text-left w-[5%] font-medium">#</th>
                <th className="p-2 text-left w-[25%] font-medium">Description</th>
                <th className="p-2 text-center font-medium">HSN/SAC</th>
                <th className="p-2 text-center font-medium">Qty</th>
                <th className="p-2 text-right font-medium">Rate</th>
                <th className="p-2 text-center font-medium">Disc.</th>
                <th className="p-2 text-center font-medium">GST %</th>
                <th className="p-2 text-right font-medium">Taxable Val.</th>
                <th className="p-2 text-right font-medium">CGST</th>
                <th className="p-2 text-right font-medium">SGST</th>
                <th className="p-2 text-right font-medium">Amount</th>
              </tr>
            </thead>
            <tbody>
              {data.items.length > 0 ? data.items.map((item, i) => (
                <tr key={i} className="border-b border-[#E2D4B8] last:border-0">
                  <td className="p-2 align-top">{i + 1}</td>
                  <td className="p-2 align-top">
                    <div className="font-bold">{item.description}</div>
                    <div className="text-[#8A9270] text-[8px] mt-0.5">{item.subtitle}</div>
                  </td>
                  <td className="p-2 text-center align-top">{item.hsn}</td>
                  <td className="p-2 text-center align-top">{item.qty}</td>
                  <td className="p-2 text-right align-top">{Number(item.rate).toFixed(2)}</td>
                  <td className="p-2 text-center align-top">—</td>
                  <td className="p-2 text-center align-top">18%</td>
                  <td className="p-2 text-right font-bold align-top">{item.taxableVal.toFixed(2)}</td>
                  <td className="p-2 text-right align-top">{item.cgst.toFixed(2)}</td>
                  <td className="p-2 text-right align-top">{item.sgst.toFixed(2)}</td>
                  <td className="p-2 text-right font-bold align-top">{item.amount.toFixed(2)}</td>
                </tr>
              )) : (
                <tr>
                  <td colSpan={11} className="p-4 text-center text-[#8A9270]">No charges for this month.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Footer Sections */}
        <div className="mt-4 flex gap-6">
          <div className="w-[60%]">
            <div className="mb-4">
              <div className="text-[9px] text-[#8A9270] font-semibold uppercase tracking-wider mb-1">Amount in Words</div>
              <div className="text-[11px] font-bold text-[#2F3A22]">Indian Rupees {numberToWords(Math.round(data.summary.total))}</div>
            </div>
            <div className="mb-4">
              <div className="text-[9px] text-[#8A9270] font-semibold uppercase tracking-wider mb-1">Terms & Conditions</div>
              <ol className="text-[9px] text-[#2F3A22] leading-[1.6] pl-3 list-decimal">
                <li>Payment due within 15 days of invoice date.</li>
                <li>Interest @18% p.a. charged on overdue amounts.</li>
                <li>Subject to Ahmedabad jurisdiction only.</li>
              </ol>
            </div>
            <div>
              <div className="text-[9px] text-[#8A9270] font-semibold uppercase tracking-wider mb-1">Declaration</div>
              <div className="text-[9px] text-[#2F3A22] leading-[1.6]">
                We declare that this invoice reflects the actual value of services supplied and that all particulars stated herein are true and correct.
              </div>
            </div>
          </div>

          <div className="w-[40%]">
            <div className="border border-[#E2D4B8] rounded bg-[#FAF4E6] p-3 text-[10px] text-[#2F3A22] leading-[2.2]">
              <div className="flex justify-between">
                <span className="text-[#6B7556]">Subtotal</span>
                <span>{data.summary.subtotal.toFixed(2)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#6B7556]">Discount</span>
                <span>-{data.summary.discount.toFixed(2)}</span>
              </div>
              <div className="flex justify-between font-semibold mt-1">
                <span>Taxable Value</span>
                <span>{data.summary.taxableValue.toFixed(2)}</span>
              </div>
              <div className="flex justify-between mt-1">
                <span className="text-[#6B7556]">CGST @9%</span>
                <span>{data.summary.cgst.toFixed(2)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#6B7556]">SGST @9%</span>
                <span>{data.summary.sgst.toFixed(2)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#6B7556]">Round Off</span>
                <span>{data.summary.roundOff.toFixed(2)}</span>
              </div>
              <div className="flex justify-between items-end border-t border-[#E2D4B8] mt-2 pt-2">
                <span className="font-bold text-[14px]">Total</span>
                <span className="font-bold text-[14px]">₹ {data.summary.total.toFixed(2)}</span>
              </div>
            </div>

            <div className="mt-8 text-center text-[10px] text-[#2F3A22]">
              <div className="font-bold mb-2">For Payzed Payments Solution Pvt. Ltd.</div>
              {/* Fake signature line for mockup */}
              <div className="mx-auto w-[120px] h-[40px] border border-transparent flex items-center justify-center font-[cursive] text-[20px] text-[#2F3A22] opacity-70 transform -rotate-6">
                Payzed Sign
              </div>
              <div className="border-t border-[#8A9270] mt-1 pt-1 w-[150px] mx-auto text-[9px] text-[#8A9270]">Authorized Signatory</div>
            </div>
          </div>
        </div>

        {/* Footer Note */}
        <div className="mt-8 text-center text-[8px] text-[#8A9270]">
          This is a computer-generated invoice and does not require a physical signature.
        </div>
      </div>
    </div>
  );
}
