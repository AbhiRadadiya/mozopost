'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

// /dashboard/orders/all — redirects to the unified orders page with the 'all' tab active
export default function AllOrdersPage() {
  const router = useRouter();
  useEffect(() => {
    // Navigate to the main orders page with the all=1 query param so it auto-selects "All Orders" tab
    router.replace('/dashboard/orders?tab=all');
  }, [router]);
  return (
    <div className="flex items-center justify-center py-20 text-sm text-[#94A3B8]">
      Loading All Orders...
    </div>
  );
}
