<?php

declare(strict_types=1);

namespace monolytics\monolytics;

use Craft;
use craft\base\Model;
use craft\base\Plugin as BasePlugin;
use craft\events\TemplateEvent;
use craft\web\View;
use monolytics\monolytics\models\Settings;
use yii\base\Event;

/**
 * @method Settings getSettings()
 */
final class Plugin extends BasePlugin
{
    public bool $hasCpSettings = true;

    public function init(): void
    {
        parent::init();

        $request = Craft::$app->getRequest();
        if (!$request->getIsSiteRequest() || $request->getIsPreview()) {
            return;
        }

        Event::on(View::class, View::EVENT_BEFORE_RENDER_PAGE_TEMPLATE, function (TemplateEvent $event): void {
            // The event comes before the view switches to the page's mode.
            if ($event->templateMode !== View::TEMPLATE_MODE_SITE) {
                return;
            }
            $view = Craft::$app->getView();

            $settings = $this->getSettings();
            $code = InstallCode::build($settings->domainCode, $settings->waitForConsent);
            if ($code !== null) {
                $view->registerJs($code, View::POS_HEAD, 'monolytics');
            }
        });
    }

    protected function createSettingsModel(): ?Model
    {
        return new Settings();
    }

    protected function settingsHtml(): ?string
    {
        return Craft::$app->getView()->renderTemplate('monolytics/_settings', [
            'settings' => $this->getSettings(),
        ]);
    }
}
