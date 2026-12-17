import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import BookingPage from './pages/BookingPage'
import HomePage from './pages/HomePage'
import OwnerPage from './pages/OwnerPage'
import './App.css'

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/booking" element={<BookingPage />} />
      <Route path="/owner" element={<OwnerPage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  )
}
