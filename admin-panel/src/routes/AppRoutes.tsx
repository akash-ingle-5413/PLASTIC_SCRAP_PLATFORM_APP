import { Route, Routes } from "react-router-dom";
import ProtectedRoute from "../auth/ProtectedRoute";
import AdminLayout from "../layouts/AdminLayout";
import LoginPage from "../pages/Login/LoginPage";
import DashboardPage from "../pages/Dashboard/DashboardPage";
import SubscribersPage from "../pages/Subscribers/SubscribersPage";
import SubscriberDetailsPage from "../pages/Subscribers/SubscriberDetailsPage";
import BannersPage from "../pages/Banners/BannersPage";
import PlansPage from "../pages/Plans/PlansPage";
import NewsPage from "../pages/News/NewsPage";
import PinRequestsPage from "../pages/PinRequests/PinRequestsPage";
import RatesPage from "../pages/Rates/RatesPage";
import OffersPage from "../pages/Offers/OffersPage";
import ComplaintsPage from "../pages/Complaints/ComplaintsPage";
import ReportsPage from "../pages/Reports/ReportsPage"; 
import NotFoundPage from "../pages/NotFound/NotFoundPage";

export default function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />

      <Route
        element={
          <ProtectedRoute>
            <AdminLayout />
          </ProtectedRoute>
        }
      >
        <Route path="/" element={<DashboardPage />} />
        <Route path="/subscribers" element={<SubscribersPage />} />
        <Route path="/subscribers/:id" element={<SubscriberDetailsPage />} />
        <Route path="/banners" element={<BannersPage />} />
        <Route path="/plans" element={<PlansPage />} />
        <Route path="/news" element={<NewsPage />} />
        <Route path="/pin-requests" element={<PinRequestsPage />} />
        <Route path="/rates" element={<RatesPage />} />
        <Route path="/offers" element={<OffersPage />} />
        <Route path="/complaints" element={<ComplaintsPage />} />
        <Route path="/reports" element={<ReportsPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}