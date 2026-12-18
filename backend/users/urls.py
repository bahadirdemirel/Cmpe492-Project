from django.urls import path

from . import views
from .wallet import WalletChallengeView, WalletNamesView, WalletVerifyView

urlpatterns = [
    path('wallet/names/', WalletNamesView.as_view(), name='wallet-names'),
    path('wallet/challenge/', WalletChallengeView.as_view(), name='wallet-challenge'),
    path('wallet/verify/', WalletVerifyView.as_view(), name='wallet-verify'),
    path('register/', views.RegisterView.as_view(), name='auth-register'),
    path('login/', views.LoginView.as_view(), name='auth-login'),
    path('logout/', views.LogoutView.as_view(), name='auth-logout'),
    path('me/', views.MeView.as_view(), name='auth-me'),
]
