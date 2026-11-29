import { Routes, Route } from 'react-router-dom';
import Navbar from './components/Navbar';
import Footer from './components/Footer';
import ProtectedRoute from './components/ProtectedRoute';

import Home from './pages/Home';
import Login from './pages/Login';
import Register from './pages/Register';
import Dashboard from './pages/Dashboard';
import SgpaCalculator from './pages/SgpaCalculator';
import Semesters from './pages/Semesters';
import SemesterDetail from './pages/SemesterDetail';
import Profile from './pages/Profile';
import Notes from './pages/Notes';
import MemoryAddress from './pages/MemoryAddress';
import ResetPassword from './pages/ResetPassword';
import NotFound from './pages/NotFound';

export default function App() {
  return (
    <div className="app-shell">
      <Navbar />
      <main style={{ flex: 1 }}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/calculator" element={<SgpaCalculator />} />

          <Route
            path="/dashboard"
            element={
              <ProtectedRoute>
                <Dashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/notes"
            element={
              <ProtectedRoute>
                <Notes />
              </ProtectedRoute>
            }
          />
          <Route
            path="/question-papers"
            element={
              <ProtectedRoute>
                <Notes resourceType="question_paper" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/semesters"
            element={
              <ProtectedRoute>
                <Semesters />
              </ProtectedRoute>
            }
          />
          <Route
            path="/semesters/:id"
            element={
              <ProtectedRoute>
                <SemesterDetail />
              </ProtectedRoute>
            }
          />
          <Route
            path="/profile"
            element={
              <ProtectedRoute>
                <Profile />
              </ProtectedRoute>
            }
          />
          <Route
            path="/memory-address"
            element={
              <ProtectedRoute adminOnly>
                <MemoryAddress />
              </ProtectedRoute>
            }
          />

          <Route path="/reset-password" element={<ResetPassword />} />

          <Route path="*" element={<NotFound />} />
        </Routes>
      </main>
      <Footer />
    </div>
  );
}
