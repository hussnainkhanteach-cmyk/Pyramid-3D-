#include <windows.h>

#include <filesystem>
#include <system_error>

#include <WebView2.h>
#include <wrl.h>

namespace {

using Microsoft::WRL::Callback;
using Microsoft::WRL::ComPtr;

constexpr wchar_t kWindowClass[] = L"MiniForge3DWindow";
constexpr wchar_t kVirtualHost[] = L"app.miniforge.local";

ComPtr<ICoreWebView2Controller> g_controller;
ComPtr<ICoreWebView2> g_webView;

void ShowError(HWND window, const wchar_t* message) {
  MessageBoxW(window, message, L"MiniForge 3D", MB_OK | MB_ICONERROR);
}

void ResizeWebView(HWND window) {
  if (!g_controller) {
    return;
  }

  RECT bounds{};
  GetClientRect(window, &bounds);
  g_controller->put_Bounds(bounds);
}

void StartWebView(HWND window, const std::filesystem::path& webDirectory) {
  const HRESULT result = CreateCoreWebView2EnvironmentWithOptions(
      nullptr, nullptr, nullptr,
      Callback<ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler>(
          [window, webDirectory](HRESULT environmentResult,
                                 ICoreWebView2Environment* environment) -> HRESULT {
            if (FAILED(environmentResult) || environment == nullptr) {
              ShowError(window,
                        L"Microsoft Edge WebView2 Runtime is required. Install the "
                        L"Evergreen WebView2 Runtime and restart MiniForge 3D.");
              return FAILED(environmentResult) ? environmentResult : E_POINTER;
            }

            return environment->CreateCoreWebView2Controller(
                window,
                Callback<ICoreWebView2CreateCoreWebView2ControllerCompletedHandler>(
                    [window, webDirectory](HRESULT controllerResult,
                                           ICoreWebView2Controller* controller) -> HRESULT {
                      if (FAILED(controllerResult) || controller == nullptr) {
                        ShowError(window, L"Could not create the MiniForge 3D window.");
                        return FAILED(controllerResult) ? controllerResult : E_POINTER;
                      }

                      g_controller = controller;
                      const HRESULT viewResult = g_controller->get_CoreWebView2(&g_webView);
                      if (FAILED(viewResult) || !g_webView) {
                        ShowError(window, L"Could not initialize the 3D editor.");
                        return viewResult;
                      }

                      ResizeWebView(window);
                      ComPtr<ICoreWebView2_3> webView3;
                      const HRESULT interfaceResult = g_webView.As(&webView3);
                      if (FAILED(interfaceResult) || !webView3) {
                        ShowError(window, L"WebView2 is missing required local file mapping support.");
                        return FAILED(interfaceResult) ? interfaceResult : E_NOINTERFACE;
                      }

                      const HRESULT mappingResult = webView3->SetVirtualHostNameToFolderMapping(
                          kVirtualHost, webDirectory.c_str(),
                          COREWEBVIEW2_HOST_RESOURCE_ACCESS_KIND_ALLOW);
                      if (FAILED(mappingResult)) {
                        ShowError(window, L"Could not load the bundled editor files.");
                        return mappingResult;
                      }

                      return g_webView->Navigate(L"https://app.miniforge.local/index.html");
                    })
                    .Get());
          })
          .Get());

  if (FAILED(result)) {
    ShowError(window,
              L"Could not start WebView2. Install the Evergreen WebView2 Runtime and try again.");
  }
}

LRESULT CALLBACK WindowProcedure(HWND window, UINT message, WPARAM wParam, LPARAM lParam) {
  switch (message) {
    case WM_CREATE: {
      wchar_t executablePath[32768]{};
      const DWORD length = GetModuleFileNameW(nullptr, executablePath, ARRAYSIZE(executablePath));
      if (length == 0 || length >= ARRAYSIZE(executablePath)) {
        ShowError(window, L"Could not find the application folder.");
        return -1;
      }

      const auto webDirectory = std::filesystem::path(executablePath).parent_path() / L"web";
      std::error_code fileError;
      if (!std::filesystem::exists(webDirectory / L"index.html", fileError)) {
        ShowError(window,
                  L"The editor files are missing. Extract the complete MiniForge 3D package "
                  L"and keep the web folder next to the executable.");
        return -1;
      }

      StartWebView(window, webDirectory);
      return 0;
    }

    case WM_SIZE:
      ResizeWebView(window);
      return 0;

    case WM_DESTROY:
      g_webView.Reset();
      g_controller.Reset();
      PostQuitMessage(0);
      return 0;

    default:
      return DefWindowProcW(window, message, wParam, lParam);
  }
}

}  // namespace

int WINAPI wWinMain(HINSTANCE instance, HINSTANCE, PWSTR, int showCommand) {
  const HRESULT comResult = CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED);
  if (FAILED(comResult)) {
    ShowError(nullptr, L"Could not initialize the Windows desktop environment.");
    return 1;
  }

  WNDCLASSEXW windowClass{};
  windowClass.cbSize = sizeof(windowClass);
  windowClass.hInstance = instance;
  windowClass.lpfnWndProc = WindowProcedure;
  windowClass.lpszClassName = kWindowClass;
  windowClass.hCursor = LoadCursorW(nullptr, IDC_ARROW);
  windowClass.hIcon = LoadIconW(nullptr, IDI_APPLICATION);
  windowClass.hbrBackground = reinterpret_cast<HBRUSH>(COLOR_WINDOW + 1);

  if (RegisterClassExW(&windowClass) == 0) {
    ShowError(nullptr, L"Could not register the application window.");
    CoUninitialize();
    return 1;
  }

  HWND window = CreateWindowExW(
      0, kWindowClass, L"MiniForge 3D", WS_OVERLAPPEDWINDOW,
      CW_USEDEFAULT, CW_USEDEFAULT, 1440, 900, nullptr, nullptr, instance, nullptr);
  if (window == nullptr) {
    ShowError(nullptr, L"Could not create the application window.");
    CoUninitialize();
    return 1;
  }

  ShowWindow(window, showCommand);
  UpdateWindow(window);

  MSG message{};
  while (GetMessageW(&message, nullptr, 0, 0) > 0) {
    TranslateMessage(&message);
    DispatchMessageW(&message);
  }

  CoUninitialize();
  return static_cast<int>(message.wParam);
}
