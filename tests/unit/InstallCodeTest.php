<?php

declare(strict_types=1);

namespace monolytics\monolytics\tests\unit;

use monolytics\monolytics\InstallCode;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;

final class InstallCodeTest extends TestCase
{
    #[Test]
    #[DataProvider('emptyCodes')]
    public function addsNothingWithoutADomainCode(string $domainCode): void
    {
        self::assertNull(InstallCode::build($domainCode, false));
    }

    public static function emptyCodes(): array
    {
        return ['empty' => [''], 'spaces' => ["  \t\n"]];
    }

    #[Test]
    public function writesTheSettingsBeforeTheTrackerRequest(): void
    {
        $code = InstallCode::build(' tjfMW3JBc7 ', false);

        self::assertSame(
            '(function (windowArg, documentArg, scriptSrc, argA, argB) {'
            . ' windowArg.monolytics = windowArg.monolytics || function () {'
            . ' (windowArg.monolytics.q = windowArg.monolytics.q || []).push(arguments); };'
            . ' windowArg._monolyticsSettings = {"domainCode":"tjfMW3JBc7","installSource":"craft"};'
            . " argA = documentArg.getElementsByTagName('head')[0];"
            . " argB = documentArg.createElement('script');"
            . ' argB.async = 1;'
            . ' argB.src = scriptSrc;'
            . ' argA.appendChild(argB);'
            . " })(window, document, 'https://cloud.monolytics.app/tracker.js');",
            $code
        );
    }

    #[Test]
    public function startsWithTrackingOffWhileWaitingForConsent(): void
    {
        self::assertStringContainsString(
            '_monolyticsSettings = {"domainCode":"abc","installSource":"craft","isTrackingEnabled":false};',
            (string)InstallCode::build('abc', true)
        );
    }

    #[Test]
    public function escapesEveryCharacterThatCouldCloseTheScript(): void
    {
        $code = (string)InstallCode::build('a</script><b>&\'"', false);

        self::assertStringContainsString(
            '"domainCode":"a\u003C/script\u003E\u003Cb\u003E\u0026\u0027\u0022"',
            $code
        );
        self::assertStringNotContainsString('</script>', $code);
    }

    #[Test]
    public function addsNothingForACodeThatIsNotValidUtf8(): void
    {
        self::assertNull(InstallCode::build("\xB1\x31", false));
    }
}
