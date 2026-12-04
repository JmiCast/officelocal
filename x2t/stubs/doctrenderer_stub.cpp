// doctrenderer without a JavaScript engine, for the WebAssembly build of x2t.
//
// The real library embeds V8 to run sdkjs (apply changes, render with the
// editors' own code). None of that fits in the browser build, so every
// conversion that needs it fails with a clear error instead. The conversions
// OfficeLocal uses (file <-> Editor.bin, drawing commands -> PDF) never get
// here.
//
// Same public API as DesktopEditor/doctrenderer/doctrenderer.h and
// docbuilder.h; the idea of stubbing it comes from CryptPad's build
// (github.com/cryptpad/onlyoffice-x2t-wasm).

#include "doctrenderer.h"
#include "docbuilder.h"

namespace NSDoctRenderer
{
	CDoctrenderer::CDoctrenderer(const std::wstring&) : m_pInternal(nullptr) {}
	CDoctrenderer::~CDoctrenderer() {}

	void CDoctrenderer::LoadConfig(const std::wstring&, const std::wstring&) {}

	bool CDoctrenderer::Execute(const std::wstring&, std::wstring& strError)
	{
		strError = L"doctrenderer: this build has no JavaScript engine";
		return false;
	}

	std::vector<std::wstring> CDoctrenderer::GetImagesInChanges() { return {}; }
	void CDoctrenderer::CreateCache(const std::wstring&, const std::wstring&) {}
	void CDoctrenderer::CreateSnapshots() {}
	void CDoctrenderer::SetAdditionalParam(const AdditionalParamType&, void*) {}

	void CDocBuilder::Initialize(const wchar_t*) {}
	void CDocBuilder::Dispose() {}
}
