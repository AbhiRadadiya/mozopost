"use client";

import { useEffect, useState } from "react";
import { api, apiErrorMessage } from "@/lib/api";

interface JobApplication {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: string;
  message: string;
  status: string;
  created_at: string;
}

export default function JobApplicationsPage() {
  const [applications, setApplications] = useState<JobApplication[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    load();
  }, []);

  async function load() {
    setLoading(true);
    try {
      const { data } = await api.get("/admin/careers");
      setApplications(data.applications || []);
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  const activeApps = applications.filter((a) => a.status === "pending");

  return (
    <div className="animate-fade-up mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-[#0F172A]">
            Job Applications
          </h1>
          <div className="flex items-center gap-2 mt-1">
            <p className="text-sm text-[#64748B]">
              Review candidates applying through the careers landing page.
            </p>
          </div>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-sm text-[#991B1B]">
          {error}
        </div>
      )}

      {/* Stats */}
      <div className="grid grid-cols-3 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-[#E5E8EF] shadow-sm">
          <div className="text-[10px] font-bold text-[#94A3B8] uppercase tracking-widest mb-2">
            Total Applications
          </div>
          <div className="text-2xl font-bold text-[#0F172A] font-mono">
            {applications.length}
          </div>
        </div>
        <div className="bg-white p-5 rounded-2xl border border-[#E5E8EF] shadow-sm">
          <div className="text-[10px] font-bold text-[#94A3B8] uppercase tracking-widest mb-2">
            Pending Review
          </div>
          <div className="text-2xl font-bold text-[#F59E0B] font-mono">
            {activeApps.length}
          </div>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-[#E5E8EF] shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E5E8EF] bg-[#F8F9FB] flex justify-between items-center">
          <h2 className="text-sm font-bold text-[#0F172A]">All Candidates</h2>
        </div>
        {loading ? (
          <div className="py-16 text-center text-sm text-[#94A3B8] animate-pulse">
            Loading applications...
          </div>
        ) : applications.length === 0 ? (
          <div className="py-16 text-center text-sm text-[#94A3B8]">
            No job applications found.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-[#E5E8EF] bg-[#F8F9FB]">
                  <th className="px-5 py-3.5 text-left text-[11px] font-semibold text-[#64748B] uppercase tracking-wider">
                    Candidate Info
                  </th>
                  <th className="px-5 py-3.5 text-left text-[11px] font-semibold text-[#64748B] uppercase tracking-wider">
                    Role Applied
                  </th>
                  <th className="px-5 py-3.5 text-left text-[11px] font-semibold text-[#64748B] uppercase tracking-wider">
                    Message
                  </th>
                  <th className="px-5 py-3.5 text-left text-[11px] font-semibold text-[#64748B] uppercase tracking-wider">
                    Date
                  </th>
                  <th className="px-5 py-3.5 text-left text-[11px] font-semibold text-[#64748B] uppercase tracking-wider">
                    Status
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {applications.map((app) => (
                  <tr
                    key={app.id}
                    className="hover:bg-[#F8F9FB] transition-colors group cursor-pointer"
                  >
                    <td className="px-5 py-4">
                      <div className="text-sm font-bold text-[#0F172A]">
                        {app.name}
                      </div>
                      <div className="text-[12px] text-[#64748B] mt-0.5">
                        {app.email}
                      </div>
                      <div className="text-[12px] text-[#64748B] mt-0.5">
                        {app.phone}
                      </div>
                    </td>
                    <td className="px-5 py-4">
                      <div className="inline-flex px-2.5 py-1 rounded-md text-xs font-semibold bg-[#EEF2FF] text-[#4F46E5]">
                        {app.role}
                      </div>
                    </td>
                    <td className="px-5 py-4 max-w-xs">
                      <div className="text-sm text-[#475569] line-clamp-2">
                        {app.message || <span className="italic text-[#94A3B8]">No message provided</span>}
                      </div>
                    </td>
                    <td className="px-5 py-4">
                      <div className="text-sm text-[#0F172A]">
                        {new Date(app.created_at).toLocaleDateString("en-IN", {
                          day: "numeric",
                          month: "short",
                          year: "numeric"
                        })}
                      </div>
                      <div className="text-xs text-[#64748B] mt-0.5">
                        {new Date(app.created_at).toLocaleTimeString("en-IN", {
                          hour: "2-digit",
                          minute: "2-digit"
                        })}
                      </div>
                    </td>
                    <td className="px-5 py-4">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold capitalize ${
                          app.status === "pending"
                            ? "bg-[#FEF3C7] text-[#D97706]"
                            : app.status === "reviewed"
                            ? "bg-[#DBEAFE] text-[#2563EB]"
                            : app.status === "accepted"
                            ? "bg-[#D1FAE5] text-[#059669]"
                            : "bg-[#F1F5F9] text-[#475569]"
                        }`}
                      >
                        {app.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
